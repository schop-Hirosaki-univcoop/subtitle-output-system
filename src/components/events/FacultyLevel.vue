<!-- FacultyLevel.vue: 学部・研究科カードの中の1つの段（段の名前・「その他」を選べるか・選択肢）。
  選択肢の下に段を足すと、この部品を入れ子にして描く。入れ子は枠で囲まず、左の線と字下げで表す（囲いが重なって見づらかったため）。
  1段目（root）は消せない -->
<template>
  <div class="faculty-level" :class="{ 'faculty-level--nested': !root }" :data-depth="depth">
    <div class="faculty-level__head">
      <label class="faculty-level__name">
        <span class="faculty-level__caption">{{ root ? '1段目の名前' : '下の段の名前' }}</span>
        <input
          v-model="level.label"
          type="text"
          class="input"
          list="gl-faculty-level-suggestions"
          placeholder="例: 学科"
          :data-focus-key="level.key"
        >
      </label>
      <label class="faculty-level__custom">
        <input v-model="level.allowCustom" type="checkbox">
        <span>「その他」（自由に書く）も選べる</span>
      </label>
      <button v-if="!root" type="button" class="btn btn-ghost btn-sm faculty-level__remove" @click="$emit('remove')">この段を削除</button>
    </div>
    <p v-if="root && !level.options.length" class="faculty-level__hint">
      選択肢を足さないと、応募フォームでは「{{ level.label || '学科' }}」を自由に書く欄になります。
    </p>
    <ul v-if="level.options.length" class="faculty-options">
      <li v-for="(option, index) in level.options" :key="option.key" class="faculty-options__item">
        <div class="faculty-option">
          <input
            v-model="option.label"
            type="text"
            class="input faculty-option__name"
            :placeholder="`${level.label || '選択肢'}の名前`"
            :aria-label="`${level.label || '選択肢'}の名前`"
            :data-focus-key="option.key"
          >
          <button v-if="!option.child" type="button" class="btn btn-ghost btn-sm" @click="addChild(option)">下の段を追加</button>
          <button type="button" class="btn btn-ghost btn-sm" :aria-label="`${option.label || '選択肢'}を削除`" @click="level.options.splice(index, 1)">削除</button>
        </div>
        <FacultyLevel v-if="option.child" :level="option.child" :depth="depth + 1" @remove="option.child = null" />
      </li>
    </ul>
    <button type="button" class="btn btn-ghost btn-sm faculty-level__add" @click="addOption">{{ level.label || '選択肢' }}を追加</button>
  </div>
</template>

<script setup>
import { draftLevel, draftOption, suggestNextLabel } from '../../events/faculty-draft.js';
import { focusByKey } from '../../events/focus-by-key.js';

const props = defineProps({
  level: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  root: { type: Boolean, default: false }
});
defineEmits(['remove']);

function addOption() {
  const option = draftOption();
  props.level.options.push(option);
  focusByKey(option.key);
}

function addChild(option) {
  option.child = draftLevel({ label: suggestNextLabel(props.level.label) });
  focusByKey(option.child.key);
}
</script>

<style scoped>
.faculty-level{
  display:flex;
  flex-direction:column;
  align-items:flex-start;
  gap:var(--space-related);
}
/* 下の段は枠で囲まず、左の線と字下げで親の選択肢にぶら下げる */
.faculty-level--nested{
  position:relative;
  margin-inline-start:var(--space-section);
}
.faculty-level--nested::before{
  content:"";
  position:absolute;
  inset-block:0;
  inset-inline-start:calc(var(--space-item) * -1);
  border-inline-start:0.125rem solid rgba(90, 140, 200, .4);
}
.faculty-level__head{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-end;
  gap:var(--space-related) var(--space-item);
}
.faculty-level__name{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  font-size:0.75rem;
  color:rgba(210, 235, 255, .78);
}
.faculty-level__name .input{
  width:8rem;
}
.faculty-level__custom{
  display:inline-flex;
  align-items:center;
  gap:var(--space-related);
  font-size:0.75rem;
  color:rgba(200, 225, 255, .74);
}
.faculty-level__hint{
  margin:0;
  font-size:0.75rem;
  color:rgba(190, 215, 245, .6);
}
.faculty-options{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  margin:0;
  padding:0;
  list-style:none;
  align-self:stretch;
}
.faculty-options__item{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.faculty-option{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
}
.faculty-option__name{
  flex:0 1 16rem;
  min-width:8rem;
}
.faculty-level__add{
  color:rgba(150, 200, 255, .9);
}
</style>
