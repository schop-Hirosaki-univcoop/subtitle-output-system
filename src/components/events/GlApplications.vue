<!-- GlApplications.vue: GL リストの「応募一覧」（絞り込み・印刷・内部スタッフの追加・日程別と応募者別の切り替え） -->
<template>
  <section class="gl-applications-card" aria-labelledby="gl-application-title">
    <div class="gl-card-header">
      <h3 id="gl-application-title" class="gl-card-title">応募一覧</h3>
      <div class="gl-card-tools">
        <label class="gl-filter-label" for="gl-source-filter">区分</label>
        <select
          id="gl-source-filter"
          class="input input--dense"
          :value="state.sourceFilter"
          :disabled="!state.hasEvent"
          @change="actions.setSourceFilter($event.target.value)"
        >
          <option v-for="option in GL_SOURCE_FILTERS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <label class="gl-filter-label" for="gl-role-filter">役割</label>
        <select
          id="gl-role-filter"
          class="input input--dense"
          :value="state.roleFilter"
          :disabled="!state.hasEvent"
          @change="actions.setRoleFilter($event.target.value)"
        >
          <option v-for="option in GL_ROLE_FILTERS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <label class="gl-filter-label" for="gl-filter">表示</label>
        <select
          id="gl-filter"
          class="input input--dense"
          :value="state.bucketFilter"
          :disabled="!state.hasEvent"
          @change="actions.setBucketFilter($event.target.value)"
        >
          <option v-for="option in GL_BUCKET_FILTERS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <button class="btn btn-secondary btn-sm" type="button" @click="actions.print()">印刷</button>
        <button
          class="btn btn-secondary btn-sm"
          type="button"
          title="日程の管理で選択した日程の、班と運営待機のスタッフを印刷します"
          @click="actions.printStaff()"
        >
          スタッフ印刷
        </button>
        <button class="btn btn-primary btn-sm" type="button" :disabled="!state.hasEvent" @click="actions.addInternal()">内部スタッフを追加</button>
      </div>
    </div>
    <p class="gl-card-status" role="status" aria-live="polite" :data-variant="state.notice.variant" :hidden="!state.notice.message">
      {{ state.notice.message }}
    </p>
    <div class="gl-card-body">
      <p v-if="!state.hasEvent" class="gl-card-note">イベントを選択してください。</p>
      <p v-else-if="!state.loading && empty" class="gl-card-note">該当する応募はありません。フォームの公開や条件を確認してください。</p>
      <div v-if="state.hasEvent && state.loading" class="hub-loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>応募情報を読み込んでいます…</span>
      </div>
      <div v-show="state.hasEvent && !state.loading" class="gl-application-views">
        <div class="gl-application-view-tabs" role="tablist" aria-label="応募一覧の表示切替">
          <button
            v-for="(tab, index) in GL_VIEWS"
            :id="`gl-view-${tab.value}`"
            :key="tab.value"
            :ref="(el) => (tabButtons[index] = el)"
            class="gl-application-view-tab"
            :class="{ 'is-active': state.view === tab.value }"
            type="button"
            role="tab"
            :aria-selected="state.view === tab.value ? 'true' : 'false'"
            :aria-controls="`gl-application-view-${tab.value}`"
            :tabindex="state.view === tab.value ? 0 : -1"
            :disabled="!state.hasEvent"
            @click="actions.setView(tab.value)"
            @keydown.left.prevent="moveTab(index, -1)"
            @keydown.right.prevent="moveTab(index, 1)"
          >
            {{ tab.label }}
          </button>
        </div>

        <section
          v-if="state.view === 'schedule'"
          id="gl-application-view-schedule"
          class="gl-application-view"
          role="tabpanel"
          aria-labelledby="gl-view-schedule"
        >
          <div class="gl-shift-board" aria-live="polite">
            <section v-for="section in state.board.sections" :key="section.id" class="gl-shift-section">
              <header class="gl-shift-section__header">
                <h4 class="gl-shift-section__title">{{ section.title }}</h4>
                <p v-if="section.date" class="gl-shift-section__meta">{{ section.date }}</p>
                <span class="gl-shift-section__count">{{ section.count }}名</span>
              </header>
              <div class="gl-shift-table">
                <div class="gl-shift-columns">
                  <section
                    v-for="column in section.columns"
                    :key="column.key"
                    class="gl-shift-column"
                    :data-variant="column.type"
                    :data-team-id="column.type === 'team' ? column.teamId : undefined"
                  >
                    <header class="gl-shift-column__header">
                      <h5 class="gl-shift-column__title">{{ column.label }}</h5>
                      <span class="gl-shift-column__count">{{ column.entries.length }}名</span>
                    </header>
                    <div class="gl-shift-column__body">
                      <p v-if="!column.entries.length" class="gl-shift-column__empty">該当なし</p>
                      <article
                        v-for="entry in column.entries"
                        :key="entry.key"
                        class="gl-shift-entry"
                        :data-bucket="entry.bucket"
                        :data-source-type="entry.applicant.sourceType"
                        :data-assignment-status="entry.status"
                        :data-team-id="entry.teamId || undefined"
                      >
                        <header class="gl-shift-entry__header">
                          <div class="gl-shift-entry__identity">
                            <span class="gl-shift-entry__name">{{ entry.applicant.name }}</span>
                            <span v-if="entry.applicant.phonetic" class="gl-shift-entry__phonetic">{{ entry.applicant.phonetic }}</span>
                          </div>
                          <button
                            v-if="entry.applicant.sourceType === 'internal'"
                            class="btn btn-ghost btn-sm"
                            type="button"
                            :aria-label="`${entry.applicant.name}を編集`"
                            @click="actions.editInternal(entry.applicant.id)"
                          >
                            編集
                          </button>
                          <span
                            v-if="entry.applicant.grade"
                            class="gl-shift-entry__grade gl-grade-badge"
                            :class="`gl-grade-badge--${entry.applicant.gradeVariant}`"
                          >
                            {{ entry.applicant.grade }}
                          </span>
                        </header>
                        <ul v-if="entry.info.length" class="gl-shift-entry__info">
                          <li v-for="info in entry.info" :key="info.label" class="gl-shift-entry__info-item">
                            <span class="gl-shift-entry__info-label">{{ info.label }}</span>
                            <span class="gl-shift-entry__info-value">{{ info.value }}</span>
                          </li>
                        </ul>
                        <p v-if="entry.applicant.note" class="gl-shift-entry__note">{{ entry.applicant.note }}</p>
                        <div class="gl-shift-entry__controls">
                          <label class="gl-shift-entry__assignment">
                            <span class="gl-shift-entry__assignment-text">班割当</span>
                            <select
                              class="input input--dense"
                              :value="entry.value"
                              @change="actions.assign(entry.glId, entry.scheduleId, $event.target.value)"
                            >
                              <option v-for="option in entry.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                            </select>
                          </label>
                          <span v-if="entry.updatedLabel" class="gl-shift-entry__updated">{{ entry.updatedLabel }}</span>
                        </div>
                      </article>
                    </div>
                  </section>
                </div>
              </div>
            </section>
          </div>
        </section>

        <section
          v-if="state.view === 'applicant'"
          id="gl-application-view-applicant"
          class="gl-application-view"
          role="tabpanel"
          aria-labelledby="gl-view-applicant"
        >
          <div class="gl-applicant-matrix-container">
            <p v-if="!state.matrix.schedules.length" class="gl-applicant-matrix__empty">日程がまだ設定されていません。</p>
            <div v-else class="gl-applicant-matrix-wrapper">
              <div class="gl-applicant-matrix-scroll">
                <table class="gl-applicant-matrix">
                  <thead>
                    <tr>
                      <th class="gl-applicant-matrix__header gl-applicant-matrix__header--applicant" scope="col">応募者</th>
                      <th
                        v-for="schedule in state.matrix.schedules"
                        :key="schedule.id"
                        class="gl-applicant-matrix__header gl-applicant-matrix__header--schedule"
                        scope="col"
                      >
                        <div class="gl-applicant-matrix__schedule">
                          <span class="gl-applicant-matrix__schedule-label">{{ schedule.title }}</span>
                          <span v-if="schedule.date" class="gl-applicant-matrix__schedule-date">{{ schedule.date }}</span>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in state.matrix.rows" :key="row.applicant.id" class="gl-applicant-matrix__row">
                      <th scope="row" class="gl-applicant-matrix__applicant">
                        <div class="gl-applicant-matrix__badges">
                          <span class="gl-badge gl-badge--source" :data-source-type="row.applicant.sourceType">{{ row.applicant.sourceLabel }}</span>
                          <span v-if="row.applicant.role" class="gl-badge gl-badge--role">{{ row.applicant.role }}</span>
                        </div>
                        <div class="gl-applicant-matrix__identity-header">
                          <div class="gl-applicant-matrix__identity">
                            <span class="gl-applicant-matrix__name">{{ row.applicant.name }}</span>
                            <span v-if="row.applicant.phonetic" class="gl-applicant-matrix__phonetic">{{ row.applicant.phonetic }}</span>
                          </div>
                          <button
                            v-if="row.applicant.sourceType === 'internal'"
                            class="btn btn-ghost btn-sm"
                            type="button"
                            :aria-label="`${row.applicant.name}を編集`"
                            @click="actions.editInternal(row.applicant.id)"
                          >
                            編集
                          </button>
                          <span
                            v-if="row.applicant.grade"
                            class="gl-applicant-matrix__grade gl-grade-badge"
                            :class="`gl-grade-badge--${row.applicant.gradeVariant}`"
                          >
                            {{ row.applicant.grade }}
                          </span>
                        </div>
                        <dl v-if="row.meta.length" class="gl-applicant-matrix__meta">
                          <template v-for="meta in row.meta" :key="meta.label">
                            <dt class="gl-applicant-matrix__meta-label">{{ meta.label }}</dt>
                            <dd class="gl-applicant-matrix__meta-value">{{ meta.value }}</dd>
                          </template>
                        </dl>
                        <p v-if="row.applicant.note" class="gl-applicant-matrix__note">{{ row.applicant.note }}</p>
                      </th>
                      <td
                        v-for="cell in row.cells"
                        :key="cell.key"
                        class="gl-applicant-matrix__cell"
                        :data-source-type="row.applicant.sourceType"
                        :data-bucket="cell.bucket"
                        :data-matches-filter="cell.matches ? 'true' : 'false'"
                        :data-assignment-status="cell.status"
                        :data-team-id="cell.teamId || undefined"
                      >
                        <div class="gl-applicant-matrix__cell-content">
                          <div class="gl-applicant-matrix__cell-header">
                            <span
                              class="gl-applicant-matrix__response-badge"
                              :class="cell.responseVariant ? `gl-applicant-matrix__response-badge--${cell.responseVariant}` : ''"
                            >
                              {{ cell.responseText }}
                            </span>
                          </div>
                          <div class="gl-applicant-matrix__assignment">
                            <select
                              class="input input--dense gl-applicant-matrix__select"
                              :value="cell.value"
                              :aria-label="`${cell.scheduleTitle}の班割当`"
                              @change="actions.assign(cell.glId, cell.scheduleId, $event.target.value)"
                            >
                              <option v-for="option in cell.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                            </select>
                            <span v-if="cell.updatedLabel" class="gl-applicant-matrix__updated">{{ cell.updatedLabel }}</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import {
  glApplicationsState as state,
  useGlApplicationsActions,
  isGlApplicationsEmpty,
  GL_SOURCE_FILTERS,
  GL_ROLE_FILTERS,
  GL_BUCKET_FILTERS,
  GL_VIEWS
} from '../../events/gl-applications-state.js';

const actions = useGlApplicationsActions();
const empty = computed(() => isGlApplicationsEmpty(state));
const tabButtons = [];

function moveTab(index, direction) {
  const next = (index + direction + GL_VIEWS.length) % GL_VIEWS.length;
  actions.setView(GL_VIEWS[next].value);
  tabButtons[next]?.focus();
}
</script>
