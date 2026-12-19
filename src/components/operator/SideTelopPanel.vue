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
