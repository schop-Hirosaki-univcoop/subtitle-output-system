// side-telop.js: 右サイドテロップの動き（扱っている日程の文言の購読・表示する文言の切り替え・追加・編集・削除）です。
// 画面（SideTelopPanel.vue・SideTelopDialog.vue）は side-telop-state.js の状態から描かれる。Firebase は src/services/side-telops.js。
import { effectScope, watch } from "vue";
import { sideTelopState } from "./side-telop-state.js";
import { operatorSession } from "./operator-state.js";
import { activeChannel } from "./telop-view.js";
import { showToast } from "./toast-state.js";
import { openDialog, closeDialog } from "../events/dialog-state.js";
import { watchSideTelops, saveSideTelops } from "../services/side-telops.js";
import {
  DEFAULT_SIDE_TELOP_ITEMS,
  normalizeSideTelopItems,
  clampSideTelopIndex,
  clampSideTelopSelection
} from "../lib/side-telop.js";
import { normalizeScheduleId, buildScheduleKey } from "../../scripts/shared/channel-paths.js";
import { ensureString } from "../../scripts/shared/text.js";

export const SIDE_TELOP_DIALOG_ID = "side-telop-dialog";

/** 編集している文言の番号（追加のときは null） */
let editingIndex = null;

/** 扱っている日程（イベントと日程が両方決まっていなければ null） */
function currentChannel() {
  const eventId = ensureString(activeChannel.value?.eventId);
  const scheduleId = normalizeScheduleId(activeChannel.value?.scheduleId || "");
  return eventId && scheduleId ? { eventId, scheduleId, key: buildScheduleKey(eventId, scheduleId) } : null;
}

/** 文言の一覧と表示中の番号を入れ、選んでいる番号を一覧の中に収めます */
function applyEntries(items, activeIndex) {
  sideTelopState.entries = items;
  sideTelopState.activeIndex = activeIndex;
  sideTelopState.selectedIndex = clampSideTelopSelection(sideTelopState.selectedIndex, items, activeIndex);
}

/**
 * 文言の一覧と表示中の番号を保存します（ディスプレイは購読で読む）。
 * 保存している間に日程が変わったら、画面には入れない（新しい日程の購読が入れる）。
 */
async function persist(items, activeIndex) {
  const channel = currentChannel();
  if (!channel) {
    showToast("日程が未選択のため右サイドテロップを保存できません。", "error");
    return;
  }
  const nextItems = normalizeSideTelopItems(items);
  const nextActive = clampSideTelopIndex(activeIndex, nextItems);
  try {
    await saveSideTelops(channel.eventId, channel.scheduleId, nextItems, nextActive);
    if (currentChannel()?.key === channel.key) applyEntries(nextItems, nextActive);
  } catch (error) {
    console.error("右サイドテロップを保存できませんでした", error);
    showToast("サイドテロップの保存に失敗しました。", "error");
  }
}

/** 扱っている日程が変わったら、その日程の文言を購読し直します（ログインしている間だけ） */
function subscribe(channel, onCleanup) {
  sideTelopState.enabled = false;
  applyEntries([], 0);
  if (!channel || !operatorSession.isAuthorized) return;
  let seeded = false;
  const stop = watchSideTelops(
    channel.eventId,
    channel.scheduleId,
    (right) => {
      // まだ無い日程には、初めの文言を入れる（入れたものが、この購読でまた届く）
      if (!right && !seeded) {
        seeded = true;
        saveSideTelops(channel.eventId, channel.scheduleId, [...DEFAULT_SIDE_TELOP_ITEMS], 0).catch((error) =>
          console.error("右サイドテロップの初めの文言を入れられませんでした", error)
        );
      }
      const items = normalizeSideTelopItems(right?.items);
      applyEntries(items, clampSideTelopIndex(right?.activeIndex, items));
      sideTelopState.enabled = true;
    },
    (error) => {
      console.error("右サイドテロップを読めませんでした", error);
      sideTelopState.enabled = false;
    }
  );
  onCleanup(stop);
}

/**
 * 扱っている日程の見張りを始めます（テロップ操作を作ったときに1回だけ）。
 * @returns {() => void} 止める
 */
export function initSideTelop() {
  const scope = effectScope(true);
  scope.run(() => {
    watch(
      () => (operatorSession.isAuthorized ? currentChannel()?.key || "" : ""),
      (_key, _previous, onCleanup) => subscribe(operatorSession.isAuthorized ? currentChannel() : null, onCleanup),
      { immediate: true }
    );
  });
  return () => scope.stop();
}

/**
 * 右サイドテロップの欄を開く・たたむ（たたんでいる間は、表示中の文言の1行だけを見せる）。
 * force に true・false を渡すと、その状態にする（Alt/⌥+T で移るときは開く）。
 */
export function toggleSideTelopPanel(force) {
  sideTelopState.expanded = typeof force === "boolean" ? force : !sideTelopState.expanded;
}

/** 文言を選びます（行を押す・Enter・Space・↑↓）。 */
function select(index) {
  sideTelopState.selectedIndex = clampSideTelopSelection(index, sideTelopState.entries, sideTelopState.activeIndex);
}

/** その文言をディスプレイに出します（「この文言を表示」）。 */
function activate(index) {
  const entries = [...sideTelopState.entries];
  select(index);
  void persist(entries, clampSideTelopIndex(index, entries));
}

/** 選んでいる文言の番号（無ければ知らせて null） */
function requireSelection() {
  const index = clampSideTelopSelection(sideTelopState.selectedIndex, sideTelopState.entries, sideTelopState.activeIndex);
  if (!Number.isInteger(index)) showToast("テロップを選択してください。", "error");
  return Number.isInteger(index) ? index : null;
}

function openEditor(index) {
  const entries = sideTelopState.entries;
  editingIndex = Number.isInteger(index) && index >= 0 && index < entries.length ? index : null;
  sideTelopState.dialog = {
    editing: editingIndex !== null,
    text: editingIndex !== null ? ensureString(entries[editingIndex]) : "",
    error: ""
  };
  openDialog(SIDE_TELOP_DIALOG_ID);
}

function remove() {
  const index = requireSelection();
  if (index === null) return;
  const entries = [...sideTelopState.entries];
  if (entries.length <= 1) {
    showToast("少なくとも1件は残してください。", "error");
    return;
  }
  entries.splice(index, 1);
  const activeIndex = clampSideTelopIndex(sideTelopState.activeIndex, entries);
  sideTelopState.selectedIndex = clampSideTelopSelection(index, entries, activeIndex);
  void persist(entries, activeIndex);
}

function closeEditor() {
  editingIndex = null;
  sideTelopState.dialog.error = "";
  closeDialog(SIDE_TELOP_DIALOG_ID);
}

function submitEditor() {
  const text = ensureString(sideTelopState.dialog.text);
  if (!text) {
    sideTelopState.dialog.error = "テロップの文言を入力してください。";
    document.getElementById("side-telop-dialog-text")?.focus();
    return;
  }
  const entries = [...sideTelopState.entries];
  const editing = editingIndex !== null && editingIndex < entries.length;
  if (editing) entries[editingIndex] = text;
  else entries.push(text);
  const activeIndex = clampSideTelopIndex(sideTelopState.activeIndex, entries);
  sideTelopState.selectedIndex = clampSideTelopSelection(editing ? editingIndex : entries.length - 1, entries, activeIndex);
  void persist(entries, activeIndex);
  closeEditor();
}

/** 欄とダイアログ（SideTelopPanel.vue・SideTelopDialog.vue）に渡す操作 */
export const sideTelopActions = {
  toggle: () => toggleSideTelopPanel(),
  select,
  activate,
  add: () => openEditor(null),
  edit: () => {
    const index = requireSelection();
    if (index !== null) openEditor(index);
  },
  remove,
  submitDialog: submitEditor,
  closeDialog: closeEditor
};
