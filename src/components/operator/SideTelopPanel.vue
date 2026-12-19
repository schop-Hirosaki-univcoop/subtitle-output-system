<!-- SideTelopPanel.vue: テロップ操作パネルの右サイドテロップの中身。たたんでいる間は表示中の文言の1行、開くと文言の一覧と操作。
  外側の <section id="side-telop-panel"> は operator.html に置いたまま（events 画面が、フォーカスの移動と高さの見張りに使う）。
  id とクラス（.side-telop-item.is-selected・#side-telop-add・#side-telop-edit・#side-telop-delete）は、events 画面のキー操作（↑↓・A・E・Delete）が使う -->
<template>
  <div class="side-telop-panel__summary">
    <h2 id="side-telop-title">右サイドテロップ</h2>
    <span v-if="summary.onAir" class="side-telop-panel__onair">表示中</span>
    <span class="side-telop-panel__summary-text">{{ summary.text }}</span>
    <button
      class="btn btn-ghost btn-sm"
      type="button"
      :aria-expanded="state.expanded ? 'true' : 'false'"
      aria-controls="side-telop-content"
      @click="actions.toggle()"
    >
      {{ state.expanded ? 'たたむ' : '開く' }} <kbd>Alt</kbd><span class="kbd-separator">/</span><kbd>⌥</kbd><span class="kbd-separator">+</span><kbd>T</kbd>
    </button>
  </div>
  <div v-show="state.expanded" id="side-telop-content" class="side-telop-panel__content">
    <div class="side-telop-panel__header">
      <p class="side-telop-panel__description">
        表示する文言をあらかじめ登録し、どれか1つを常に表示します（この日程のディスプレイの右上）。
      </p>
      <button id="side-telop-add" class="btn btn-primary btn-sm" type="button" :disabled="!state.enabled" @click="actions.add()">
        文言を追加 <kbd>A</kbd>
      </button>
    </div>
    <div class="side-telop-panel__body">
      <p v-if="!state.entries.length" class="side-telop-empty">まだ文言がありません。「文言を追加」から追加してください。</p>
      <ol v-else id="side-telop-list" class="side-telop-list">
        <li
          v-for="(entry, index) in state.entries"
          :key="index"
          class="side-telop-item"
          :class="{ 'is-active': index === state.activeIndex, 'is-selected': index === state.selectedIndex }"
          tabindex="0"
          :data-index="index"
          @click="actions.select(index)"
          @keydown.enter.self.prevent="actions.select(index)"
          @keydown.space.self.prevent="actions.select(index)"
        >
          <div class="side-telop-item__header">
            <span class="side-telop-item__number">#{{ index + 1 }}</span>
            <button
              type="button"
              class="side-telop-item__activate"
              :disabled="!state.enabled || index === state.activeIndex"
              :title="index === state.activeIndex ? '現在表示中' : '右サイドテロップを切り替え'"
              :aria-label="`#${index + 1} を右サイドに表示する`"
              @click.stop="actions.activate(index)"
            >
              <span aria-hidden="true">⏵</span>{{ index === state.activeIndex ? '表示中' : 'この文言を表示' }}
            </button>
          </div>
          <p class="side-telop-item__text">{{ entry || '（未設定）' }}</p>
        </li>
      </ol>
    </div>
    <div class="side-telop-panel__actions">
      <div class="side-telop-panel__toolbar">
        <button id="side-telop-edit" class="btn btn-ghost btn-sm" type="button" :disabled="!state.enabled || !selection.canEdit" @click="actions.edit()">
          編集 <kbd>E</kbd>
        </button>
        <button
          id="side-telop-delete"
          class="btn btn-ghost btn-sm"
          type="button"
          :disabled="!state.enabled || !selection.canDelete"
          :title="selection.deleteTitle"
          @click="actions.remove()"
        >
          削除 <kbd>Delete</kbd>
        </button>
      </div>
      <span class="side-telop-selection" role="status">{{ selection.label }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { sideTelopState as state, useSideTelopActions, sideTelopSummary, sideTelopSelection } from '../../operator/side-telop-state.js';

const actions = useSideTelopActions();
const summary = computed(() => sideTelopSummary(state.entries, state.activeIndex));
const selection = computed(() => sideTelopSelection(state.entries, state.selectedIndex));
</script>

<style scoped>
.side-telop-panel__summary {
  display: flex;
  align-items: center;
  gap: var(--space-related);
  min-width: 0;
}
.side-telop-panel__onair {
  padding: var(--padding-tag);
  border-radius: var(--radius-tag);
  border: 0.0625rem solid var(--color-onair);
  color: #ffb4ab;
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
}
.side-telop-panel__summary-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.875rem;
}
.side-telop-panel__content {
  display: flex;
  flex-direction: column;
  gap: var(--space-related);
}
.side-telop-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-item);
  flex-wrap: wrap;
}
.side-telop-panel__description {
  margin: 0;
  color: #dfe6fb;
  line-height: 1.55;
  font-size: 0.75rem;
}
.side-telop-panel__body {
  margin: 0;
  padding: var(--padding-surface);
  border-radius: var(--radius-surface);
  background: rgba(9, 12, 20, 0.45);
  border: 0.0625rem solid rgba(255, 255, 255, 0.06);
}
.side-telop-item__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-item);
}
.side-telop-item__number {
  font-weight: 700;
  color: #a9d6ff;
  font-size: 0.75rem;
}
.side-telop-item__text {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 0.75rem;
  line-height: 1.62;
}
.side-telop-item__activate {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: var(--space-inner);
  padding: var(--padding-control);
  border-radius: var(--radius-control);
  border: 0.0625rem solid rgba(62, 177, 255, 0.35);
  color: #e8f6ff;
  background: linear-gradient(120deg, rgba(62, 177, 255, 0.35), rgba(29, 203, 255, 0.15));
  font-weight: 700;
  font-size: 0.75rem;
  letter-spacing: 0.0078125em;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.side-telop-item.is-active .side-telop-item__activate,
.side-telop-item.is-active .side-telop-item__activate:disabled {
  opacity: 1;
  border-color: rgba(248, 113, 113, 0.65);
  background: linear-gradient(120deg, rgba(248, 113, 113, 0.32), rgba(239, 68, 68, 0.2));
  color: #ffe4e6;
}
.side-telop-item__activate:hover:not(:disabled) {
  transform: translateY(-0.0625rem);
  box-shadow: 0 0.5rem 2rem rgba(0, 0, 0, 0.25), 0 0 0 0.0625rem rgba(62, 177, 255, 0.4);
  background: linear-gradient(120deg, rgba(62, 177, 255, 0.55), rgba(29, 203, 255, 0.25));
}
.side-telop-item__activate:active:not(:disabled) {
  transform: translateY(0);
  box-shadow: 0 0.25rem 1rem rgba(0, 0, 0, 0.22);
}
.side-telop-item__activate:disabled {
  opacity: 0.65;
  cursor: not-allowed;
  border-color: rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: #c7d3e8;
}
.side-telop-empty {
  margin: 0;
  padding: var(--padding-surface);
  color: #d7d9e3;
  font-size: 0.75rem;
}
.side-telop-selection {
  color: #b8c2d6;
  font-size: 0.75rem;
}
</style>
