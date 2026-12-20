<!-- GlApplications.vue: GL リストの「応募一覧」（絞り込み・印刷・内部スタッフの追加・応募者ごとの表） -->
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
      <section v-show="state.hasEvent && !state.loading" class="gl-application-view" aria-label="応募者ごとの班割当">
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
                  <!-- 中身が変わっていない行は描き直さない（班割当を1つ変えるたびに、すべての選択肢を書き直していた） -->
                  <tr
                    v-for="row in state.matrix.rows"
                    :key="row.applicant.id"
                    v-memo="[row.signature, state.redraw]"
                    class="gl-applicant-matrix__row"
                  >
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
  GL_BUCKET_FILTERS
} from '../../events/gl-applications-state.js';

const actions = useGlApplicationsActions();
const empty = computed(() => isGlApplicationsEmpty(state));
</script>

<style scoped>
.btn-secondary{
  background:var(--color-primary);
  border-color:var(--color-primary);
  box-shadow:var(--shadow-float);
}
.gl-applications-card{
  background:rgba(10, 26, 42, .6);
  border:0.0625rem solid rgba(120, 160, 200, .16);
  border-radius:var(--radius-surface);
  padding:var(--padding-surface);
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-applicant-matrix__badges{display:flex;gap:var(--space-related);flex-wrap:wrap;}
.gl-badge{display:inline-flex;align-items:center;gap:var(--space-inner);padding:var(--padding-tag);border-radius:64rem;font-size:0.75rem;font-weight:700;line-height:1;background:rgba(12, 28, 48, .6);border:0.0625rem solid rgba(120, 160, 200, .3);color:#dfefff;}
.gl-badge--source[data-source-type="internal"]{background:rgba(40, 130, 90, .35);border-color:rgba(80, 200, 140, .6);color:#caffe0;}
.gl-badge--source[data-source-type="external"]{background:rgba(70, 110, 160, .35);border-color:rgba(120, 170, 220, .5);color:#dbeaff;}
.gl-badge--role{background:rgba(110, 90, 180, .3);border-color:rgba(170, 150, 230, .45);color:#f1e7ff;}
.gl-card-tools{
  display:flex;
  align-items:center;
  justify-content:flex-end;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.gl-application-view{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.gl-applicant-matrix-container{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.gl-applicant-matrix-wrapper{
  border:0.0625rem solid rgba(120, 160, 200, .26);
  border-radius:0; /* padding がない（表が端に接する）ので角丸なし */
  background:linear-gradient(180deg, rgba(10, 24, 42, .82), rgba(6, 18, 34, .9));
  box-shadow:0 1rem 2rem rgba(4, 12, 28, .35);
  overflow:hidden;
}
.gl-applicant-matrix-scroll{
  overflow-x:auto;
  max-width:100%;
}
.gl-applicant-matrix{
  width:100%;
  min-width:32rem;
  border-collapse:separate;
  border-spacing:0;
  color:#e6f1ff;
}
.gl-applicant-matrix__header--applicant{
  min-width:16rem;
  border-right:0.0625rem solid rgba(120, 160, 200, .18);
  position:sticky;
  left:0;
  z-index:3;
  box-shadow:1rem 0 1rem rgba(4, 12, 26, .35);
}
.gl-applicant-matrix__header--schedule{
  text-align:center;
}
.gl-applicant-matrix__schedule{
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:var(--space-inner);
}
.gl-applicant-matrix__schedule-label{
  font-size:0.75rem;
}
.gl-applicant-matrix__schedule-date{
  font-size:0.75rem;
  color:rgba(200, 225, 255, .72);
}
.gl-applicant-matrix__applicant{
  min-width:16rem;
  border-right:0.0625rem solid rgba(120, 160, 200, .18);
  position:sticky;
  left:0;
  z-index:2;
  box-shadow:1rem 0 1rem rgba(4, 12, 26, .35);
}
.gl-applicant-matrix__identity-header{
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.gl-applicant-matrix__identity{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
}
.gl-grade-badge{
  display:inline-flex;
  align-items:center;
  padding:var(--padding-tag);
  border-radius:64rem;
  font-size:0.75rem;
  font-weight:600;
  letter-spacing:0.0078125em;
  background:rgba(58, 102, 160, .28);
  color:rgba(220, 238, 255, .9);
}
.gl-grade-badge--year1{background:rgba(70, 130, 220, .32);color:rgba(230, 242, 255, .95);}
.gl-grade-badge--year2{background:rgba(64, 170, 170, .32);color:rgba(225, 245, 245, .95);}
.gl-grade-badge--year3{background:rgba(110, 170, 110, .32);color:rgba(235, 250, 235, .95);}
.gl-grade-badge--year4{background:rgba(200, 150, 80, .32);color:rgba(255, 244, 230, .95);}
.gl-grade-badge--year5{background:rgba(170, 110, 190, .34);color:rgba(245, 235, 255, .96);}
.gl-grade-badge--year6{background:rgba(205, 90, 115, .34);color:rgba(255, 235, 240, .95);}
.gl-grade-badge--other{background:rgba(100, 120, 150, .34);color:rgba(225, 235, 245, .92);}
.gl-applicant-matrix__name{
  font-size:0.875rem;
  font-weight:700;
  color:#f0f6ff;
}
.gl-applicant-matrix__phonetic{
  font-size:0.75rem;
  color:rgba(200, 225, 255, .7);
}
.gl-applicant-matrix__grade{margin-left:auto;}
.gl-applicant-matrix__meta{
  margin:0;
  display:grid;
  grid-template-columns:auto 1fr;
  column-gap:var(--space-related);
  row-gap:var(--space-inner);
}
.gl-applicant-matrix__meta-label{
  font-size:0.75rem;
  color:rgba(175, 205, 235, .7);
}
.gl-applicant-matrix__meta-value{
  font-size:0.75rem;
  color:rgba(220, 240, 255, .9);
  word-break:break-word;
}
.gl-applicant-matrix__note{
  margin:0;
  font-size:0.75rem;
  line-height:1.55;
  color:rgba(210, 230, 255, .9);
  white-space:pre-wrap;
}
.gl-applicant-matrix__cell{
  border-right:0.0625rem solid rgba(120, 160, 200, .14);
  min-width:8rem;
}
.gl-applicant-matrix__cell-content{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-applicant-matrix__cell-header{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
}
.gl-applicant-matrix__response-badge{
  padding:var(--padding-tag);
  border-radius:var(--radius-tag);
  font-size:0.75rem;
  font-weight:600;
  background:rgba(120, 140, 170, .32);
  color:rgba(215, 228, 242, .88);
}
.gl-applicant-matrix__response-badge--available{
  background:rgba(60, 110, 200, .38);
  color:rgba(225, 240, 255, .95);
}
.gl-applicant-matrix__response-badge--unavailable{
  background:rgba(190, 70, 90, .45);
  color:rgba(255, 225, 230, .96);
}
.gl-applicant-matrix__response-badge--staff{
  background:rgba(210, 160, 70, .4);
  color:rgba(255, 240, 220, .96);
}
.gl-applicant-matrix__response-badge--other{
  background:rgba(90, 130, 180, .36);
  color:rgba(220, 235, 250, .94);
}
.gl-applicant-matrix__response-badge--unknown{
  background:rgba(105, 125, 150, .32);
  color:rgba(205, 215, 230, .8);
}
.gl-applicant-matrix__assignment{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-applicant-matrix__select{
  width:100%;
}
.gl-applicant-matrix__updated{
  font-size:0.75rem;
  color:rgba(180, 210, 240, .72);
}
.gl-applicant-matrix__cell[data-matches-filter="false"]{
  opacity:.35;
}
.gl-applicant-matrix__cell[data-assignment-status="team"]{
  background:rgba(16, 34, 68, .88);
  border-color:rgba(90, 140, 220, .35);
}
.gl-applicant-matrix__cell[data-assignment-status="absent"]{
  background:rgba(60, 18, 28, .88);
  border-color:rgba(180, 70, 90, .38);
}
.gl-applicant-matrix__cell[data-assignment-status="staff"]{
  background:rgba(56, 36, 14, .88);
  border-color:rgba(190, 140, 60, .35);
}
.gl-applicant-matrix__cell[data-assignment-status="unavailable"]{
  background:rgba(26, 32, 48, .88);
  border-color:rgba(120, 150, 180, .28);
}
.gl-applicant-matrix__cell[data-assignment-status="pending"]{
  background:rgba(10, 24, 42, .88);
}
.gl-applicant-matrix__empty{
  margin:0;
  padding:var(--padding-surface);
  border:0.0625rem dashed rgba(110, 150, 200, .45);
  border-radius:var(--radius-surface);
  color:rgba(200, 220, 245, .78);
  background:rgba(8, 20, 36, .7);
  text-align:center;
}
.gl-filter-label{
  font-size:0.75rem;
  color:rgba(200, 225, 255, .7);
  white-space:nowrap;
}
</style>
