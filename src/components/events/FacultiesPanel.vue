<!-- FacultiesPanel.vue: 学部・学科設定のカード（学部カードの一覧・保存・変更を破棄）。
  GL 応募フォームで使う「学部 → 学科 / 課程 → 専攻 → コース」の階層を編集する -->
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
            <button class="btn btn-primary btn-sm" type="button" @click="addFaculty">学部を追加</button>
            <p class="gl-faculty-builder-note">弘前大学の「学部 → 学科 / 課程 → 専攻 → コース」のような階層をカード形式で設定できます。</p>
          </div>
          <p v-if="!state.faculties.length" class="gl-faculty-empty">学部カードを追加して所属の階層構造を設定してください。</p>
          <div class="gl-faculty-list" aria-live="polite">
            <article v-for="(faculty, index) in state.faculties" :key="faculty.key" class="gl-faculty-card" :data-card-key="faculty.key">
              <header class="gl-faculty-card-header">
                <div class="gl-faculty-card-title">
                  <label class="gl-faculty-label">学部名
                    <input v-model="faculty.name" type="text" class="input" placeholder="学部名を入力してください" :data-focus-key="faculty.key">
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
        <p class="gl-config-hint">各カードで学部名と階層ラベル（例: 学科・課程・専攻）を入力し、必要に応じて選択肢や下位階層を追加してください。選択肢を作成しない場合は自由入力欄として扱われます。</p>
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
import { focusByKey } from '../../events/focus-by-key.js';

const actions = useFacultiesActions();

const resetDisabled = computed(() => state.saving || (state.savedCount === 0 && state.faculties.length === 0));

function addFaculty() {
  const faculty = draftFaculty();
  state.faculties.push(faculty);
  focusByKey(faculty.key);
}

/** 学部カードを1つ上・下へ（端なら何もしない）。動かしたカードが見えるようにする */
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
