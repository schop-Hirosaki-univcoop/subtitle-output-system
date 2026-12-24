<!-- FacultiesPanel.vue: 学部・学科設定（学部・研究科のカードの一覧・保存・変更を破棄）。枠はカードだけにする（入れ子の段は FacultyLevel.vue が字下げで描く）。
  GL 応募フォームで使う「学部 → 学科 / 課程 → 専攻 → コース」「研究科 → 専攻 → コース」の階層と、種別（学部・大学院（修士）・大学院（博士））を編集する。
  応募フォームは、学年に合う種別の学部・研究科だけを出す -->
<template>
  <section class="faculties-editor" aria-labelledby="gl-faculty-admin-title">
    <header class="faculties-editor__header">
      <h3 id="gl-faculty-admin-title" class="gl-card-title">学部・研究科の一覧</h3>
      <p v-if="state.meta" class="faculties-editor__meta">{{ state.meta }}</p>
      <p class="gl-card-status" role="status" aria-live="polite" :data-variant="state.status.variant" :hidden="!state.status.text">
        {{ state.status.text }}
      </p>
      <button class="btn btn-primary btn-sm faculties-editor__add" type="button" :disabled="state.loading" @click="addFaculty">学部・研究科を追加</button>
    </header>
    <p v-if="state.loading" class="gl-card-note" role="status">共通設定を読み込んでいます…</p>
    <template v-else>
      <p class="gl-config-hint">
        カード1枚が、応募フォームの「学部・研究科」の選択肢1つです。下に「学科 → コース」のように段を作れます。
        応募フォームでは、学年に合う種別だけが出ます（1〜6年は学部、修士は大学院（修士）、博士は大学院（博士））。
      </p>
      <p v-if="!state.faculties.length" class="faculties-editor__empty">まだありません。「学部・研究科を追加」から作ってください。</p>
      <ol v-else class="faculty-list" aria-live="polite">
        <li v-for="(faculty, index) in state.faculties" :key="faculty.key" class="faculty-card" :data-card-key="faculty.key">
          <div class="faculty-card__head">
            <label class="faculty-card__field">
              <span class="faculty-card__caption">種別</span>
              <select v-model="faculty.kind" class="input">
                <option v-for="kind in FACULTY_KINDS" :key="kind.value" :value="kind.value">{{ kind.label }}</option>
              </select>
            </label>
            <label class="faculty-card__field faculty-card__field--name">
              <span class="faculty-card__caption">学部・研究科名</span>
              <input v-model="faculty.name" type="text" class="input" placeholder="例: 理工学部" :data-focus-key="faculty.key">
            </label>
            <div class="faculty-card__actions">
              <button type="button" class="btn btn-ghost btn-sm" :aria-label="`${faculty.name || 'このカード'}を1つ上へ`" :disabled="index === 0" @click="move(index, -1)">↑</button>
              <button type="button" class="btn btn-ghost btn-sm" :aria-label="`${faculty.name || 'このカード'}を1つ下へ`" :disabled="index === state.faculties.length - 1" @click="move(index, 1)">↓</button>
              <button type="button" class="btn btn-danger btn-sm" @click="state.faculties.splice(index, 1)">削除</button>
            </div>
          </div>
          <FacultyLevel :level="faculty.root" root />
        </li>
      </ol>
      <div class="gl-config-actions">
        <button class="btn btn-ghost btn-sm" type="button" :disabled="resetDisabled" @click="actions.reset()">変更を破棄</button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="state.saving" @click="actions.save()">共通設定を保存</button>
      </div>
    </template>
    <datalist id="gl-faculty-level-suggestions">
      <option v-for="label in FACULTY_LEVEL_SUGGESTIONS" :key="label" :value="label"></option>
    </datalist>
  </section>
</template>

<script setup>
import { computed, nextTick } from 'vue';
import FacultyLevel from './FacultyLevel.vue';
import { facultiesState as state, useFacultiesActions } from '../../events/faculties-state.js';
import { draftFaculty, FACULTY_LEVEL_SUGGESTIONS } from '../../events/faculty-draft.js';
import { FACULTY_KINDS } from '../../lib/gl-faculty-utils.js';
import { focusByKey } from '../../events/focus-by-key.js';

const actions = useFacultiesActions();

const resetDisabled = computed(() => state.saving || (state.savedCount === 0 && state.faculties.length === 0));

function addFaculty() {
  const faculty = draftFaculty();
  state.faculties.push(faculty);
  focusByKey(faculty.key);
}

/** カードを1つ上・下へ（端なら何もしない）。動かしたカードが見えるようにする */
async function move(index, direction) {
  const target = index + direction;
  if (target < 0 || target >= state.faculties.length) return;
  const [faculty] = state.faculties.splice(index, 1);
  state.faculties.splice(target, 0, faculty);
  await nextTick();
  document.querySelector(`[data-card-key="${CSS.escape(faculty.key)}"]`)?.scrollIntoView({ block: 'nearest' });
}
</script>

<style scoped>
.faculties-editor{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.faculties-editor__header{
  display:flex;
  flex-wrap:wrap;
  align-items:baseline;
  gap:var(--space-related) var(--space-item);
}
.faculties-editor__meta{
  margin:0;
  font-size:0.75rem;
  color:rgba(200, 220, 245, .65);
}
.faculties-editor__empty{
  margin:0;
  font-size:0.75rem;
  color:rgba(195, 220, 250, .75);
}
.faculties-editor__add{
  margin-inline-start:auto;
}
.faculty-list{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  margin:0;
  padding:0;
  list-style:none;
}
/* 枠はカードだけ */
.faculty-card{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  border:0.0625rem solid rgba(120, 160, 210, .25);
  border-radius:var(--radius-surface);
  padding:var(--padding-surface);
  background:rgba(8, 20, 36, .78);
}
.faculty-card__head{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-end;
  gap:var(--space-related) var(--space-item);
}
.faculty-card__field{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
}
.faculty-card__field--name{
  flex:1 1 16rem;
}
.faculty-card__caption{
  font-size:0.75rem;
  color:rgba(210, 235, 255, .78);
}
.faculty-card__actions{
  display:flex;
  gap:var(--space-related);
  margin-inline-start:auto;
}
</style>
