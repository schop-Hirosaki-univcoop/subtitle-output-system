<!-- GlPanel.vue: GL リストのパネル（表示モードのタブ・募集設定・応募一覧） -->
<template>
  <div class="gl-panel-switcher">
    <div class="gl-panel-tabs">
      <span class="gl-panel-tabs__label" aria-hidden="true">表示モード</span>
      <div class="gl-panel-tabs__buttons" role="tablist" aria-label="GLリストの表示を切り替え">
        <button
          v-for="(tab, index) in GL_PANEL_TABS"
          :id="`gl-tab-${tab.id}`"
          :key="tab.id"
          :ref="(el) => (tabButtons[index] = el)"
          class="gl-panel-tab"
          :class="{ 'is-active': state.tab === tab.id }"
          type="button"
          role="tab"
          :aria-selected="state.tab === tab.id ? 'true' : 'false'"
          :aria-controls="`gl-tabpanel-${tab.id}`"
          :tabindex="state.tab === tab.id ? 0 : -1"
          @click="actions.setTab(tab.id)"
          @keydown.left.prevent="moveTab(index, -1)"
          @keydown.right.prevent="moveTab(index, 1)"
        >
          <span class="gl-panel-tab__label">{{ tab.label }}</span>
        </button>
      </div>
    </div>
    <div class="gl-panel-surfaces">
      <section
        id="gl-tabpanel-config"
        class="gl-panel-tabpanel"
        role="tabpanel"
        aria-labelledby="gl-tab-config"
        :hidden="state.tab !== 'config'"
      >
        <div class="gl-panel-scroll">
          <section class="gl-config-card" aria-labelledby="gl-config-title">
            <div class="gl-card-header">
              <h3 id="gl-config-title" class="gl-card-title">募集設定</h3>
              <p
                class="gl-card-status"
                role="status"
                aria-live="polite"
                :data-variant="state.status.variant"
                :hidden="!state.status.message"
              >
                {{ state.status.message }}
              </p>
            </div>
            <div class="gl-card-body">
              <p v-if="!state.hasEvent" class="gl-card-note">イベントを選択してください。</p>
              <div v-else class="gl-config-content">
                <div class="gl-config-row">
                  <label class="gl-config-label" for="gl-period-start">募集開始</label>
                  <div class="gl-config-control">
                    <input id="gl-period-start" v-model="state.form.startAt" class="input" type="datetime-local">
                  </div>
                </div>
                <div class="gl-config-row">
                  <label class="gl-config-label" for="gl-period-end">募集終了</label>
                  <div class="gl-config-control">
                    <input id="gl-period-end" v-model="state.form.endAt" class="input" type="datetime-local">
                  </div>
                </div>
                <div class="gl-config-row">
                  <label class="gl-config-label" for="gl-team-count">班の数</label>
                  <div class="gl-config-control">
                    <input
                      id="gl-team-count"
                      v-model="state.form.teamCount"
                      class="input input--dense"
                      type="number"
                      inputmode="numeric"
                      min="0"
                      :max="MAX_TEAM_COUNT"
                      step="1"
                      placeholder="例: 12"
                      @change="actions.changeTeamCount()"
                    >
                    <p class="gl-config-hint">班は「1班」「2班」のように自動生成されます。欠席・運営は自動で含まれます。</p>
                  </div>
                </div>
                <div class="gl-config-row gl-config-row--schedule-teams">
                  <span class="gl-config-label">日程ごとの班数</span>
                  <div class="gl-config-control gl-config-control--schedule-teams">
                    <p class="gl-config-hint">空欄の場合は上記のデフォルト班数を利用します。</p>
                    <div class="gl-schedule-teams">
                      <p v-if="!state.schedules.length" class="gl-schedule-teams__empty">
                        日程がありません。日程を追加するとここに表示されます。
                      </p>
                      <div v-else class="gl-schedule-teams__list">
                        <div v-for="schedule in state.schedules" :key="schedule.id" class="gl-schedule-team">
                          <div class="gl-schedule-team__header">
                            <div class="gl-schedule-team__title">
                              <span class="gl-schedule-team__label">{{ schedule.label }}</span>
                              <span v-if="schedule.date" class="gl-schedule-team__date">{{ schedule.date }}</span>
                            </div>
                            <label class="gl-schedule-team__field">
                              <span class="gl-schedule-team__field-label">班の数</span>
                              <input
                                :id="scheduleTeamInputId(schedule.id)"
                                v-model="state.form.scheduleTeams[schedule.id]"
                                class="input input--dense gl-schedule-team__input"
                                type="number"
                                min="0"
                                :max="MAX_TEAM_COUNT"
                                step="1"
                                inputmode="numeric"
                                :placeholder="state.defaultTeamCount > 0 ? String(state.defaultTeamCount) : ''"
                                @change="actions.changeScheduleTeam(schedule.id)"
                              >
                            </label>
                          </div>
                          <p class="gl-schedule-team__note">
                            {{ scheduleTeamNote(state.form.scheduleTeams[schedule.id], state.defaultTeamCount) }}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="gl-config-actions">
                  <button class="btn btn-primary btn-sm" type="button" :disabled="state.busy" @click="actions.save()">
                    設定を保存
                  </button>
                  <button class="btn btn-ghost btn-sm" type="button" @click="actions.copyUrl()">応募URLをコピー</button>
                  <span class="visually-hidden" aria-live="polite">{{ state.copyAnnouncement }}</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </section>
      <section
        id="gl-tabpanel-applications"
        class="gl-panel-tabpanel"
        role="tabpanel"
        aria-labelledby="gl-tab-applications"
        :hidden="state.tab !== 'applications'"
      >
        <div class="gl-panel-scroll">
          <!-- 応募一覧は大きいので、タブを開いているときだけ描く -->
          <GlApplications v-if="state.tab === 'applications'" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import GlApplications from './GlApplications.vue';
import { MAX_TEAM_COUNT } from '../../lib/gl-utils.js';
import {
  glConfigState as state,
  useGlConfigActions,
  scheduleTeamNote,
  scheduleTeamInputId,
  GL_PANEL_TABS
} from '../../events/gl-config-state.js';

const actions = useGlConfigActions();
const tabButtons = [];

function moveTab(index, direction) {
  const next = (index + direction + GL_PANEL_TABS.length) % GL_PANEL_TABS.length;
  actions.setTab(GL_PANEL_TABS[next].id);
  tabButtons[next]?.focus();
}
</script>

<style scoped>
.gl-panel-switcher{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  flex:1 1 auto;
  min-height:0;
}
.gl-panel-tabs{
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(58, 104, 162, .45);
  background:linear-gradient(135deg, rgba(12, 32, 52, .85), rgba(10, 24, 44, .88));
  box-shadow:0 1rem 2rem rgba(4, 12, 30, .4), inset 0 0.0625rem 0 rgba(255, 255, 255, .05);
}
.gl-panel-tabs__label{
  display:inline-flex;
  align-items:center;
  font-size:0.75rem;
  letter-spacing:0.125em;
  text-transform:uppercase;
  color:rgba(168, 208, 255, .85);
  font-weight:700;
}
.gl-panel-tabs__buttons{
  display:flex;
  flex:1 1 auto;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.gl-panel-tab{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:var(--space-inner);
  padding:var(--padding-control);
  border-radius:64rem;
  border:0.0625rem solid rgba(56, 120, 186, .45);
  background:rgba(12, 26, 44, .7);
  color:rgba(202, 220, 244, .88);
  font-size:0.75rem;
  font-weight:600;
  letter-spacing:0.015625em;
  cursor:pointer;
  transition:transform .18s ease, border-color .18s ease, background .18s ease, color .18s ease;
}
.gl-panel-tab__label{
  display:inline-flex;
  align-items:center;
  gap:var(--space-inner);
}
.gl-panel-tab:hover{
  transform:translateY(-0.0625rem);
  border-color:rgba(30, 200, 255, .55);
  color:#e6f6ff;
}
.gl-panel-tab[aria-selected="true"]{
  background:linear-gradient(135deg, rgba(46, 141, 255, .42), rgba(30, 200, 255, .28));
  border-color:rgba(30, 200, 255, .7);
  color:#f5fbff;
  box-shadow:0 0 0 0.0625rem rgba(14, 160, 230, .35);
}
.gl-panel-tab[disabled]{
  cursor:not-allowed;
  opacity:.55;
}
.gl-panel-tab:focus-visible{
  outline:0.125rem solid rgba(110, 200, 255, .8);
  outline-offset:0.125rem;
}
.gl-panel-surfaces{
  flex:1 1 auto;
  min-height:0;
  display:flex;
}
.gl-panel-tabpanel{
  flex:1 1 auto;
  min-height:0;
  display:flex;
  flex-direction:column;
}
.gl-panel-scroll{
  flex:1 1 auto;
  min-height:0;
  overflow:auto;
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.gl-config-content{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
}
.gl-config-row{
  display:grid;
  gap:var(--space-related);
  grid-template-columns:minmax(4rem, 8rem) minmax(0, 1fr);
}
.gl-config-label{
  font-weight:600;
  font-size:0.75rem;
  color:rgba(210, 232, 255, .85);
}
.gl-config-control{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-config-row--schedule-teams{
  align-items:flex-start;
}
.gl-config-control--schedule-teams{
  gap:var(--space-related);
}
.gl-schedule-teams{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-schedule-teams__empty{
  margin:0;
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem dashed rgba(120, 160, 200, .4);
  background:rgba(12, 24, 42, .55);
  color:rgba(200, 225, 255, .7);
}
.gl-schedule-teams__list{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-schedule-team{
  border:0.0625rem solid rgba(120, 160, 200, .28);
  border-radius:var(--radius-control);
  background:rgba(12, 28, 48, .58);
  padding:var(--padding-control);
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.gl-schedule-team__header{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-end;
  justify-content:space-between;
  gap:var(--space-related);
}
.gl-schedule-team__title{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
}
.gl-schedule-team__label{
  font-weight:600;
  color:rgba(215, 235, 255, .92);
}
.gl-schedule-team__date{
  font-size:0.75rem;
  color:rgba(195, 220, 250, .65);
}
.gl-schedule-team__field{
  display:flex;
  align-items:center;
  gap:var(--space-related);
}
.gl-schedule-team__field-label{
  font-size:0.75rem;
  color:rgba(200, 225, 255, .75);
  white-space:nowrap;
}
.gl-schedule-team__input{
  max-width:8rem;
}
.gl-schedule-team__note{
  margin:0;
  font-size:0.75rem;
  color:rgba(200, 225, 255, .68);
}
</style>
