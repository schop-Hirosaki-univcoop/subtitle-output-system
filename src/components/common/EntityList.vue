<!-- EntityList.vue: 管理画面の一覧（イベント・日程・ルビ辞書・Pick Up Question）
  選択は1つの集合だけ（src/events/list-selection.js）。
  - 行を押す・↑↓・Home・End：その1件だけを選ぶ。Enter：その行で確定（confirm。辞書などでは編集）
  - チェック・Ctrl/⌘+クリック・Space：選択に足す／外す（multiselect のときだけ）
  - Delete：その行を削除（removable のときだけ。remove） -->
<template>
  <ul
    v-if="items.length"
    :id="listId"
    ref="listEl"
    class="entity-list"
    role="listbox"
    :aria-label="label"
    aria-orientation="vertical"
    :aria-multiselectable="multiselect ? 'true' : 'false'"
    :aria-activedescendant="activeOptionId"
    tabindex="0"
    @keydown="onKeydown"
    @focus="onListFocus"
  >
    <li
      v-for="item in items"
      :id="optionId(item.id)"
      :key="item.id"
      class="entity-item"
      :class="{ 'is-selected': selectedSet.has(item.id), 'is-muted': item.muted }"
      role="option"
      :aria-selected="selectedSet.has(item.id) ? 'true' : 'false'"
      tabindex="0"
      :data-id="item.id"
      @click="onRowClick($event, item.id)"
      @focus="focusedId = item.id"
    >
      <div class="entity-label">
        <span class="entity-name">
          {{ item.name }}<span v-if="item.badge" class="entity-badge" :class="`entity-badge--${item.badgeVariant || 'active'}`">{{ item.badge }}</span>
        </span>
        <span class="entity-meta">{{ item.meta }}</span>
      </div>
      <input
        v-if="multiselect"
        type="checkbox"
        class="entity-checkbox"
        :aria-label="`${item.name} を選択に含める`"
        :checked="selectedSet.has(item.id)"
        @click.stop
        @change="emit('toggle', item.id, $event.target.checked)"
      >
    </li>
  </ul>
  <p v-else-if="ready" class="entity-empty">{{ emptyText }}</p>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';

const props = defineProps({
  items: { type: Array, required: true },
  /** 選択中（キー操作の起点） */
  selectedId: { type: String, default: '' },
  /** 選ばれているものすべて */
  selectedIds: { type: Array, default: () => [] },
  /** 一覧の名前（読み上げ用） */
  label: { type: String, required: true },
  listId: { type: String, required: true },
  /** 各行の id の前に付ける文字（aria-activedescendant と、外から行へ移るときに使う） */
  optionIdPrefix: { type: String, required: true },
  emptyText: { type: String, required: true },
  ready: { type: Boolean, default: true },
  /** 2件以上を選べるか（チェックを出すか） */
  multiselect: { type: Boolean, default: true },
  /** Delete で削除できるか */
  removable: { type: Boolean, default: false }
});
const emit = defineEmits(['select', 'confirm', 'toggle', 'remove']);
// 1件だけ選べる一覧では、selectedId が選んでいるもの
const selectedSet = computed(() => new Set(props.multiselect ? props.selectedIds : props.selectedId ? [props.selectedId] : []));

const listEl = ref(null);
const focusedId = ref('');
const optionId = (id) => `${props.optionIdPrefix}${id}`;
const activeId = computed(() => {
  const ids = props.items.map((item) => item.id);
  if (ids.includes(focusedId.value)) return focusedId.value;
  if (ids.includes(props.selectedId)) return props.selectedId;
  return ids[0] || '';
});
const activeOptionId = computed(() => (activeId.value ? optionId(activeId.value) : undefined));

function focusItem(id) {
  // 選ぶと、画面の側がパネルにフォーカスを移すことがある（次のフレーム）。そのあとで行に戻す
  nextTick(() => {
    requestAnimationFrame(() => {
      const element = listEl.value?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      element?.focus();
    });
  });
}

function onRowClick(event, id) {
  if (props.multiselect && (event.ctrlKey || event.metaKey)) {
    emit('toggle', id, !selectedSet.value.has(id));
    return;
  }
  emit('select', id);
}

function onListFocus(event) {
  // 一覧そのものに来たら、選択中（なければ先頭）の行へ移す
  if (event.target === listEl.value && activeId.value) focusItem(activeId.value);
}

function onKeydown(event) {
  // 画面全体のキー操作がすでに扱ったもの（パネルの ↑↓ など）は、二重に動かさない
  if (event.defaultPrevented) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  // チェックボックスなどの操作は、その部品に任せる
  if (event.target instanceof HTMLElement && event.target.closest('input, button, select, textarea, a')) return;
  const ids = props.items.map((item) => item.id);
  const row = event.target instanceof HTMLElement ? event.target.closest('[data-id]') : null;
  const currentId = row?.dataset.id || activeId.value;
  const index = ids.indexOf(currentId);
  let next = null;
  switch (event.key) {
    case 'ArrowDown':
    case 'Down':
      next = ids[Math.min(ids.length - 1, index + 1)];
      break;
    case 'ArrowUp':
    case 'Up':
      next = ids[Math.max(0, index - 1)];
      break;
    case 'Home':
      next = ids[0];
      break;
    case 'End':
      next = ids[ids.length - 1];
      break;
    case ' ':
      if (!currentId || !props.multiselect) return;
      event.preventDefault();
      emit('toggle', currentId, !selectedSet.value.has(currentId));
      return;
    case 'Delete':
      if (!currentId || !props.removable) return;
      event.preventDefault();
      emit('remove', currentId);
      return;
    case 'Enter':
      if (!currentId) return;
      event.preventDefault();
      emit('confirm', currentId);
      return;
    default:
      return;
  }
  if (!next) return;
  event.preventDefault();
  emit('select', next);
  focusItem(next);
}
</script>
