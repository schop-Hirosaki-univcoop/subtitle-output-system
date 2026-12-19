<!-- FacultyLevel.vue: 学部カードの中の1つの階層（階層ラベル・「その他」を許すか・選択肢）。
  選択肢の下に階層を足すと、この部品を入れ子にして描く。最上位の階層は消せない -->
<template>
  <section class="gl-faculty-level" :data-depth="depth">
    <header class="gl-faculty-level-header">
      <label class="gl-faculty-label">階層ラベル
        <input
          v-model="level.label"
          type="text"
          class="input"
          list="gl-faculty-level-suggestions"
          placeholder="例: 学科"
          :data-focus-key="level.key"
          @input="$emit('label-input')"
        >
      </label>
      <label class="gl-faculty-checkbox">
        <input v-model="level.allowCustom" type="checkbox">
        <span>「その他」の自由入力を許可</span>
      </label>
      <button v-if="!root" type="button" class="btn btn-ghost btn-sm" @click="$emit('remove')">階層を削除</button>
    </header>
    <div class="gl-faculty-options">
      <article v-for="(option, index) in level.options" :key="option.key" class="gl-faculty-option">
        <div class="gl-faculty-option-header">
          <label class="gl-faculty-label">名称
            <input v-model="option.label" type="text" class="input" placeholder="選択肢名を入力" :data-focus-key="option.key">
          </label>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="選択肢を削除" @click="level.options.splice(index, 1)">削除</button>
        </div>
        <div class="gl-faculty-option-children">
          <FacultyLevel v-if="option.child" :level="option.child" :depth="depth + 1" @remove="option.child = null" />
        </div>
        <div class="gl-faculty-option-footer">
          <button v-if="!option.child" type="button" class="btn btn-ghost btn-sm" @click="addChild(option)">下位階層を追加</button>
          <button v-else type="button" class="btn btn-ghost btn-sm" @click="option.child = null">下位階層を削除</button>
        </div>
      </article>
    </div>
    <div class="gl-faculty-level-footer">
      <button type="button" class="btn btn-ghost btn-sm" @click="addOption">選択肢を追加</button>
    </div>
  </section>
</template>

<script setup>
import { draftLevel, draftOption, suggestNextLabel } from '../../events/faculty-draft.js';
import { focusByKey } from '../../events/focus-by-key.js';

const props = defineProps({
  level: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  root: { type: Boolean, default: false }
});
defineEmits(['remove', 'label-input']);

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
.gl-faculty-checkbox{
  display:inline-flex;
  align-items:center;
  gap:var(--space-related);
  font-size:0.75rem;
  color:rgba(200, 225, 255, .74);
}
.gl-faculty-level{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  border:0.0625rem solid rgba(115, 155, 205, .2);
  border-radius:var(--radius-control);
  padding:var(--padding-control);
  background:rgba(10, 26, 46, .65);
}
.gl-faculty-level-header{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
  align-items:center;
  justify-content:space-between;
}
.gl-faculty-options{
  display:grid;
  gap:var(--space-item);
}
.gl-faculty-level-footer{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.gl-faculty-option{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  border:0.0625rem solid rgba(110, 150, 210, .22);
  border-radius:var(--radius-control);
  padding:var(--padding-control);
  background:rgba(6, 18, 32, .7);
}
.gl-faculty-option-header{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
  align-items:flex-start;
  justify-content:space-between;
}
.gl-faculty-option-footer{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.gl-faculty-option-children{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  border-left:0.125rem solid rgba(90, 140, 200, .45);
  padding:0;
  margin-inline-start:var(--space-item);
}
.gl-faculty-option-children .gl-faculty-level{
}
</style>
