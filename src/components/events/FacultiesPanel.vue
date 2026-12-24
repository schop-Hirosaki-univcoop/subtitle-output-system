<!-- FacultiesPanel.vue: 学部・学科設定のカード（学部カードの一覧・保存・変更を破棄）。
  GL 応募フォームで使う「学部 → 学科 / 課程 → 専攻 → コース」「研究科 → 専攻 → コース」の階層と、種別（学部・大学院（修士）・大学院（博士））を編集する。
  応募フォームは、学年に合う種別の学部・研究科だけを出す -->
<template>
  <section class="gl-config-card" aria-labelledby="gl-faculty-admin-title">
    <div class="gl-card-header">
      <h3 id="gl-faculty-admin-title" class="gl-card-title">学部・学科リスト</h3>
      <p class="gl-card-status" role="status" aria-live="polite" :data-variant="state.status.variant" :hidden="!state.status.text">
        {{ state.status.text }}
      </p>
    </div>
    <div class="gl-card-body">
      <p v-if="state.loading" class="gl-card-note" role="status">共通設定を読み込んでいます…</p>
      <div v-else id="gl-faculty-admin-content">
        <p v-if="state.meta" class="gl-config-meta">{{ state.meta }}</p>
        <div class="gl-faculty-builder">
          <div class="gl-faculty-builder-header">
            <button class="btn btn-primary btn-sm" type="button" @click="addFaculty">学部・研究科を追加</button>
            <p class="gl-faculty-builder-note">弘前大学の「学部 → 学科 / 課程 → 専攻 → コース」「研究科 → 専攻 → コース」のような階層をカード形式で設定できます。種別に合わせて、応募フォームでは学年に合う学部・研究科だけが出ます（1〜6年は学部、修士は大学院（修士）、博士は大学院（博士））。</p>
          </div>
          <p v-if="!state.faculties.length" class="gl-faculty-empty">学部・研究科のカードを追加して所属の階層構造を設定してください。</p>
          <div class="gl-faculty-list" aria-live="polite">
            <article v-for="(faculty, index) in state.faculties" :key="faculty.key" class="gl-faculty-card" :data-card-key="faculty.key">
              <header class="gl-faculty-card-header">
                <div class="gl-faculty-card-title">
                  <label class="gl-faculty-label">種別
                    <select v-model="faculty.kind" class="input">
                      <option v-for="kind in FACULTY_KINDS" :key="kind.value" :value="kind.value">{{ kind.label }}</option>
                    </select>
                  </label>
                  <label class="gl-faculty-label">学部・研究科名
                    <input v-model="faculty.name" type="text" class="input" placeholder="学部・研究科名を入力してください" :data-focus-key="faculty.key">
                  </label>
                </div>
                <div class="gl-faculty-card-actions">
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="1つ上に移動" @click="move(index, -1)">↑</button>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="1つ下に移動" @click="move(index, 1)">↓</button>
                  <button type="button" class="btn btn-danger btn-sm" @click="state.faculties.splice(index, 1)">削除</button>
                </div>
              </header>
              <div class="gl-faculty-card-body">
                <div class="gl-faculty-field">
                  <label class="gl-faculty-label">最上位の階層名
                    <input
                      :value="faculty.fallback"
                      type="text"
                      class="input"
                      list="gl-faculty-level-suggestions"
                      placeholder="例: 学科"
                      @input="onFallbackInput(faculty, $event)"
                    >
                  </label>
                  <p class="gl-faculty-hint">選択肢を追加しない場合は、この名称の自由入力欄になります。</p>
                </div>
                <div class="gl-faculty-level-root">
                  <FacultyLevel :level="faculty.root" root @label-input="syncFallbackFromRoot(faculty)" />
                </div>
              </div>
            </article>
          </div>
        </div>
        <p class="gl-config-hint">各カードで種別・学部・研究科名と階層ラベル（例: 学科・課程・専攻）を入力し、必要に応じて選択肢や下位階層を追加してください。選択肢を作成しない場合は自由入力欄として扱われます。</p>
        <div class="gl-config-actions">
          <button class="btn btn-primary btn-sm" type="button" :disabled="state.saving" @click="actions.save()">共通設定を保存</button>
          <button class="btn btn-ghost btn-sm" type="button" :disabled="resetDisabled" @click="actions.reset()">変更を破棄</button>
        </div>
      </div>
      <datalist id="gl-faculty-level-suggestions">
        <option v-for="label in FACULTY_LEVEL_SUGGESTIONS" :key="label" :value="label"></option>
      </datalist>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick } from 'vue';
import FacultyLevel from './FacultyLevel.vue';
import { facultiesState as state, useFacultiesActions } from '../../events/faculties-state.js';
import { draftFaculty, editFallback, syncFallbackFromRoot, FACULTY_LEVEL_SUGGESTIONS } from '../../events/faculty-draft.js';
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

/** 最上位の階層名：空にしたら、その場で階層ラベルに戻す */
function onFallbackInput(faculty, event) {
  editFallback(faculty, event.target.value);
  if (!event.target.value) event.target.value = faculty.fallback;
}
</script>

<style scoped>
.gl-config-meta{
  margin:0;
  font-size:0.75rem;
  color:rgba(200, 220, 245, .65);
}
#gl-faculty-admin-content:not([hidden]){
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.gl-faculty-builder{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(130, 170, 210, .18);
  background:rgba(12, 26, 44, .55);
  box-shadow:0 1rem 2rem rgba(5, 12, 24, .35);
}
.gl-faculty-builder-header{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-start;
  gap:var(--space-item);
  justify-content:space-between;
}
.gl-faculty-builder-note{
  margin:0;
  flex:1 1 16rem;
  font-size:0.75rem;
  color:rgba(200, 225, 255, .68);
}
.gl-faculty-empty{
  margin:0;
  font-size:0.75rem;
  color:rgba(195, 220, 250, .75);
  border:0.0625rem dashed rgba(135, 170, 215, .38);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  background:rgba(10, 24, 42, .55);
}
.gl-faculty-list{
  display:grid;
  gap:var(--space-item);
}
.gl-faculty-card{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  border:0.0625rem solid rgba(120, 160, 210, .25);
  border-radius:var(--radius-surface);
  padding:var(--padding-surface);
  background:rgba(8, 20, 36, .78);
  box-shadow:0 0.5rem 2rem rgba(4, 10, 24, .45);
}
.gl-faculty-card-header{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-start;
  justify-content:space-between;
  gap:var(--space-item);
}
.gl-faculty-card-title{
  flex:1 1 16rem;
  display:grid;
  grid-template-columns:minmax(8rem, auto) minmax(0, 1fr);
  gap:var(--space-related);
}
.gl-faculty-card-actions{
  display:flex;
  align-items:center;
  gap:var(--space-related);
}
.gl-faculty-field{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-faculty-hint{
  margin:0;
  font-size:0.75rem;
  color:rgba(190, 215, 245, .6);
}
.gl-faculty-level-root{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
</style>
