<!-- EventsPanel.vue: イベントの管理パネル（見出しのボタン・読み込み中・知らせ・一覧・下の操作） -->
<template>
  <div class="module-header">
    <div class="module-heading">
      <h2 id="events-title">イベントの管理</h2>
      <p class="module-description">
        イベントを追加・編集・削除できます。イベントを選択し、次のステップへ引き継ぎます。<br>キーボードショートカット: <kbd>↑</kbd><kbd>↓</kbd> でイベントを選択, <kbd>Enter</kbd> で確定, <kbd>A</kbd> で追加, <kbd>E</kbd> で編集, <kbd>Delete</kbd> で削除
      </p>
    </div>
    <div class="module-actions">
      <button class="btn btn-primary btn-sm" type="button" :disabled="!state.canAdd" @click="actions.addEvent()">イベントを追加 <kbd>A</kbd></button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!state.canPrint" @click="actions.printEvents()">
        印刷 <kbd>Ctrl</kbd><span class="kbd-separator">/</span><kbd>⌘</kbd><kbd>P</kbd>
      </button>
      <button class="btn btn-ghost btn-sm" type="button" :disabled="!state.canRefresh || state.refreshing" @click="actions.refreshEvents()">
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
      <!-- 知らせ：エラーは赤、成功は緑、注意は黄 -->
      <div class="hub-alert" :class="`hub-alert--${state.alert.tone}`" role="alert" :hidden="!state.alert.message">{{ state.alert.message }}</div>
      <p
        class="flow-selection-note"
        :class="{ 'section-focus-highlight': state.selectionNote.highlight }"
        :hidden="!state.selectionNote.visible"
      >
        進めるイベントをカードから選択してください。
      </p>
      <EntityList
        :items="state.items"
        :selected-id="state.selectedId"
        :checked-ids="state.checkedIds"
        :ready="state.ready"
        label="イベント一覧"
        list-id="flow-event-list"
        option-id-prefix="flow-event-option-"
        empty-text="まだイベントが登録されていません。まずはイベントを追加してください。"
        @select="actions.selectEvent"
        @confirm="actions.confirmEvent"
        @set-checked="actions.setChecked"
      />
    </div>
  </div>
  <EntityActionBar
    id="flow-event-action-panel"
    :selected-label="state.selectedLabel"
    :checked-count="state.checkedIds.length"
    placeholder="イベントを選択してください"
    @edit="actions.editSelected()"
    @delete="actions.deleteSelected()"
    @delete-checked="actions.deleteChecked()"
  />
</template>

<script setup>
import EntityList from '../common/EntityList.vue';
import EntityActionBar from '../common/EntityActionBar.vue';
import { eventsPanelState as state, useEventsPanelActions } from '../../events/events-panel-state.js';

const actions = useEventsPanelActions();
</script>
