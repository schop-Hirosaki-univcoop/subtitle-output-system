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
          <GlApplications />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import GlApplications from './GlApplications.vue';
import { MAX_TEAM_COUNT } from '../../../scripts/events/panels/gl-utils.js';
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
