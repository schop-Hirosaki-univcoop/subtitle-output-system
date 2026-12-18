<!-- SchedulesPanel.vue: 日程の管理パネル（見出しのボタン・読み込み中・知らせ・一覧・下の操作） -->
<template>
  <div class="module-header">
    <div class="module-heading">
      <h2 id="schedule-admin-title">日程の管理</h2>
      <p class="module-description">
        選択したイベントに紐づく日程を整理できます。日程を選択し、次のツールに引き継ぎます。<br>キーボードショートカット: <kbd>↑</kbd><kbd>↓</kbd> で日程を選択, <kbd>Space</kbd> か <kbd>Ctrl</kbd><span class="kbd-separator">/</span><kbd>⌘</kbd>+クリックで選択に追加, <kbd>A</kbd> で追加, <kbd>R</kbd> で再読み込み, <kbd>E</kbd> で編集, <kbd>Delete</kbd> で削除
      </p>
    </div>
    <div class="module-actions">
      <button class="btn btn-primary btn-sm" type="button" :disabled="!state.canAdd" @click="actions.addSchedule()">日程を追加 <kbd>A</kbd></button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!state.canRefresh || state.refreshing" @click="actions.refreshSchedules()">
        再読み込み <kbd>R</kbd>
      </button>
    </div>
  </div>
  <div class="module-body">
    <div class="flow-pane flow-pane--primary">
      <div class="hub-loading" role="status" aria-live="polite" :hidden="!state.loading.active">
        <span class="spinner" aria-hidden="true"></span>
        <span>{{ state.loading.active ? state.loading.message : '' }}</span>
      </div>
      <FlowAlert />
      <p
        class="flow-selection-note"
        :class="{ 'section-focus-highlight': state.selectionNote.highlight }"
        :hidden="!state.selectionNote.visible"
      >
        次のステップに進む日程をカードから選択してください。
      </p>
      <p class="flow-selection-note flow-selection-note--status" :hidden="!state.committedLabel">
        現在のテロップ操作: <span>{{ state.committedLabel }}</span>
      </p>
      <EntityList
        :items="state.items"
        :selected-id="state.selectedId"
        :selected-ids="state.selectedIds"
        :ready="state.ready"
        label="日程一覧"
        list-id="flow-schedule-list"
        option-id-prefix="flow-schedule-option-"
        empty-text="このイベントにはまだ日程が登録されていません。まずは日程を追加してください。"
        @select="actions.selectSchedule"
        @confirm="actions.confirmSchedule"
        @toggle="actions.toggleSelected"
      />
    </div>
  </div>
  <EntityActionBar
    id="flow-schedule-action-panel"
    :selected-label="state.selectedLabel"
    :selected-count="state.selectedIds.length"
    placeholder="日程を選択してください"
    @edit="actions.editSelected()"
    @delete="actions.deleteSelected()"
    @delete-selection="actions.deleteSelection()"
  >
    <template #toolbar="{ canActOnSelected }">
      <button
        class="btn btn-ghost btn-sm"
        type="button"
        :disabled="!canActOnSelected || state.linkCopy.busy"
        title="この日程の参加者に配る、質問フォームの共通リンクをコピーします"
        @click="actions.copyQuestionLink()"
      >
        {{ state.linkCopy.copied ? 'コピーしました' : '質問フォームのURLをコピー' }}
      </button>
    </template>
  </EntityActionBar>
</template>

<script setup>
import EntityList from '../common/EntityList.vue';
import EntityActionBar from '../common/EntityActionBar.vue';
import FlowAlert from './FlowAlert.vue';
import { schedulesPanelState as state, useSchedulesPanelActions } from '../../events/schedules-panel-state.js';

const actions = useSchedulesPanelActions();
</script>
