// side-telop-panel.js: 右サイドテロップ操作パネルの実装です。 右サイドテロップのプリセット管理と送出更新を扱います。
import { get, onValue, serverTimestamp, update } from "../firebase.js";
import { getSideTelopsRef } from "../firebase.js";
import { normalizeScheduleId, buildScheduleKey } from "../../shared/channel-paths.js";
import { resolveNowShowingReference } from "../questions.js";
import { openDialog, closeDialog } from "../ui-helpers.js";
import { sideTelopState } from "../../../src/operator/side-telop-state.js";

const DEFAULT_SIDE_TELOP_ITEMS = [
  "まずは自己紹介です…",
  "質問や不安・悩みをどんどん送ってみよう！",
  "沢山の質問ありがとうございました！"
];
const DEFAULT_SIDE_TELOP = DEFAULT_SIDE_TELOP_ITEMS[0];

function ensureString(value) {
  return typeof value === "string" ? value.trim() : String(value ?? "").trim();
}

function resolveSideTelopChannel(app) {
  const hasChannelAccessor = app && typeof app.getActiveChannel === "function";
  const { eventId = "", scheduleId = "" } = hasChannelAccessor ? app.getActiveChannel() || {} : {};
  const normalizedEventId = ensureString(eventId);
  const normalizedScheduleId = normalizeScheduleId(scheduleId || "");
  if (!normalizedEventId || !normalizedScheduleId) {
    return { ref: null, eventId: "", scheduleId: "" };
  }
  return { ref: getSideTelopsRef(normalizedEventId, normalizedScheduleId), eventId: normalizedEventId, scheduleId: normalizedScheduleId };
}

function normalizeItems(items) {
  const base = Array.isArray(items) ? items : [];
  const normalized = base.map((item) => ensureString(item)).filter((text) => text.length > 0);
  return normalized.length ? normalized : [...DEFAULT_SIDE_TELOP_ITEMS];
}

function clampActiveIndex(activeIndex, items) {
  if (!Array.isArray(items) || !items.length) return 0;
  const normalized = Number.isInteger(activeIndex) ? activeIndex : 0;
  return Math.min(Math.max(normalized, 0), items.length - 1);
}

function clampSelectedIndex(selectedIndex, items, fallbackIndex = null) {
  if (!Array.isArray(items) || !items.length) return null;
  if (Number.isInteger(selectedIndex)) {
    const normalized = Math.min(Math.max(selectedIndex, 0), items.length - 1);
    return normalized;
  }
  if (Number.isInteger(fallbackIndex)) {
    return clampActiveIndex(fallbackIndex, items);
  }
  return null;
}

/** 日程が決まっていて操作できるかを、右サイドテロップの欄（SideTelopPanel.vue）に伝えます。 */
function renderSideTelopControls(app, enabled) {
  sideTelopState.enabled = Boolean(enabled);
}

function getActiveSideTelopText(app) {
  const items = Array.isArray(app.state?.sideTelopEntries) ? app.state.sideTelopEntries : [];
  const activeIndex = clampActiveIndex(app.state?.sideTelopActiveIndex ?? 0, items);
  return ensureString(items[activeIndex] || DEFAULT_SIDE_TELOP) || DEFAULT_SIDE_TELOP;
}

async function pushActiveSideTelopToDisplay(app, expectedChannelKey = null) {
  if (!app || typeof app.isDisplayOnline !== "function") return;
  const renderOnline = app.state?.renderChannelOnline !== false;
  const displayOnline = app.isDisplayOnline();
  if (!renderOnline || !displayOnline) return;

  // チャンネルが変更されていないか確認
  if (expectedChannelKey !== null) {
    const currentChannel = resolveSideTelopChannel(app);
    const currentChannelKey = currentChannel.eventId && currentChannel.scheduleId
      ? buildScheduleKey(currentChannel.eventId, currentChannel.scheduleId)
      : "";
    if (currentChannelKey !== expectedChannelKey) {
      // チャンネルが変更された場合は処理を中断
      return;
    }
  }

  // 完全正規化: sideTelopRightはnowShowingから削除（sideTelops/rightから取得可能）
  // sideTelops/rightは既に別途監視されているため、nowShowingへの書き込みは不要
  const activeText = getActiveSideTelopText(app);
  const { ref: sideTelopRef, eventId, scheduleId } = resolveSideTelopChannel(app);
  if (!eventId || !scheduleId || !sideTelopRef) {
    return;
  }
  try {
    // sideTelops/rightのactiveIndexを更新することで、表示側で取得可能
    const currentData = await get(sideTelopRef);
    const currentValue = currentData?.exists?.() ? currentData.val() || {} : {};
    const items = normalizeItems(currentValue?.right?.items || []);
    const currentActiveIndex = clampActiveIndex(currentValue?.right?.activeIndex ?? 0, items);
    const targetIndex = items.findIndex((item) => ensureString(item) === activeText);
    const newActiveIndex = targetIndex >= 0 ? targetIndex : currentActiveIndex;
    
    if (newActiveIndex !== currentActiveIndex) {
      await update(sideTelopRef, {
        right: {
          ...(currentValue?.right || {}),
          activeIndex: newActiveIndex,
          updatedAt: serverTimestamp()
        }
      });
    }
  } catch (error) {
  }
}

async function persistSideTelops(app, items, activeIndex = 0) {
  const { ref: sideTelopRef, eventId, scheduleId } = resolveSideTelopChannel(app);
  if (!sideTelopRef || !eventId || !scheduleId) {
    app.toast("日程が未選択のため右サイドテロップを保存できません。", "error");
    return;
  }
  const channelKey = buildScheduleKey(eventId, scheduleId);
  const normalizedItems = normalizeItems(items);
  const normalizedActiveIndex = clampActiveIndex(activeIndex, normalizedItems);
  try {
    await update(sideTelopRef, {
      right: {
        items: normalizedItems,
        activeIndex: normalizedActiveIndex,
        updatedAt: serverTimestamp()
      }
    });
    // 保存後にチャンネルが変更されていないか確認
    const currentChannel = resolveSideTelopChannel(app);
    const currentChannelKey = currentChannel.eventId && currentChannel.scheduleId
      ? buildScheduleKey(currentChannel.eventId, currentChannel.scheduleId)
      : "";
    if (currentChannelKey !== channelKey) {
      // チャンネルが変更された場合は状態を更新しない
      return;
    }
    app.state.sideTelopEntries = normalizedItems;
    app.state.sideTelopActiveIndex = normalizedActiveIndex;
    await pushActiveSideTelopToDisplay(app, channelKey);
    // 再度チャンネルを確認
    const finalChannel = resolveSideTelopChannel(app);
    const finalChannelKey = finalChannel.eventId && finalChannel.scheduleId
      ? buildScheduleKey(finalChannel.eventId, finalChannel.scheduleId)
      : "";
    if (finalChannelKey === channelKey) {
      app.state.sideTelopLastPushedText = getActiveSideTelopText(app);
    }
  } catch (error) {
    app.toast("サイドテロップの保存に失敗しました。", "error");
  }
}

export async function startSideTelopListener(app) {
  if (!app) return;
  if (app.sideTelopUnsubscribe) {
    app.sideTelopUnsubscribe();
    app.sideTelopUnsubscribe = null;
  }
  const { ref: sideTelopRef, eventId, scheduleId } = resolveSideTelopChannel(app);
  if (!sideTelopRef || !eventId || !scheduleId) {
    renderSideTelopControls(app, false);
    app.state.sideTelopEntries = [];
    app.state.sideTelopActiveIndex = 0;
    app.state.sideTelopEditingIndex = null;
    app.state.sideTelopSelectedIndex = null;
    app.state.sideTelopChannelKey = "";
    app.state.sideTelopLastPushedText = "";
    renderSideTelopList(app);
    return;
  }
  const channelKey = buildScheduleKey(eventId, scheduleId);
  const channelChangedBeforeSubscribe = app.state.sideTelopChannelKey !== channelKey;
  if (channelChangedBeforeSubscribe) {
    renderSideTelopControls(app, false);
    app.state.sideTelopEntries = [];
    app.state.sideTelopActiveIndex = 0;
    app.state.sideTelopEditingIndex = null;
    app.state.sideTelopSelectedIndex = null;
    app.state.sideTelopLastPushedText = "";
    renderSideTelopList(app);
  } else {
    renderSideTelopControls(app, true);
  }
  let initialized = false;
  app.sideTelopUnsubscribe = onValue(
    sideTelopRef,
    async (snapshot) => {
      // チャンネルが変更されていないか再確認
      const currentChannel = resolveSideTelopChannel(app);
      const currentChannelKey = currentChannel.eventId && currentChannel.scheduleId
        ? buildScheduleKey(currentChannel.eventId, currentChannel.scheduleId)
        : "";
      if (currentChannelKey !== channelKey) {
        // チャンネルが変更された場合は処理を中断
        return;
      }
      const channelChanged = app.state.sideTelopChannelKey !== channelKey;
      const data = snapshot?.exists?.() ? snapshot.val() || {} : {};
      const items = normalizeItems(data?.right?.items || []);
      const activeIndex = clampActiveIndex(data?.right?.activeIndex, items);
      if (!initialized) {
        initialized = true;
        renderSideTelopControls(app, true);
      }
      app.state.sideTelopEntries = items;
      app.state.sideTelopActiveIndex = activeIndex;
      if (!Number.isInteger(app.state.sideTelopEditingIndex) || app.state.sideTelopEditingIndex >= items.length) {
        app.state.sideTelopEditingIndex = null;
      }
      if (!Number.isInteger(app.state.sideTelopSelectedIndex) || app.state.sideTelopSelectedIndex >= items.length) {
        app.state.sideTelopSelectedIndex = clampSelectedIndex(null, items, activeIndex);
      }
      app.state.sideTelopChannelKey = channelKey;
      renderSideTelopList(app);
      const nextText = getActiveSideTelopText(app);
      if (channelChanged || app.state.sideTelopLastPushedText !== nextText) {
        try {
          await pushActiveSideTelopToDisplay(app, channelKey);
          // チャンネルが変更されていないか再確認
          const finalChannel = resolveSideTelopChannel(app);
          const finalChannelKey = finalChannel.eventId && finalChannel.scheduleId
            ? buildScheduleKey(finalChannel.eventId, finalChannel.scheduleId)
            : "";
          if (finalChannelKey === channelKey) {
            app.state.sideTelopLastPushedText = nextText;
          }
        } catch (error) {
        }
      }
    },
    (error) => {
      renderSideTelopControls(app, false);
    }
  );

  // 初期データが無ければ作成
  try {
    const initialSnap = await get(sideTelopRef);
    if (!initialSnap?.exists?.()) {
      await persistSideTelops(app, DEFAULT_SIDE_TELOP_ITEMS, 0);
    }
  } catch (error) {
  }
}

export function stopSideTelopListener(app) {
  if (app?.sideTelopUnsubscribe) {
    app.sideTelopUnsubscribe();
    app.sideTelopUnsubscribe = null;
  }
}

/**
 * 右サイドテロップの欄を開く・たたむ（たたんでいる間は、表示中の文言の1行だけを見せる）。
 * force に true・false を渡すと、その状態にする（Alt/⌥+T で移るときは開く）。
 */
export function toggleSideTelopPanel(app, force) {
  sideTelopState.expanded = typeof force === "boolean" ? force : !sideTelopState.expanded;
}

/** 文言の一覧・表示中・選んでいるものを、右サイドテロップの欄（SideTelopPanel.vue）に入れます。 */
export function renderSideTelopList(app) {
  const entries = Array.isArray(app.state?.sideTelopEntries) ? app.state.sideTelopEntries : [];
  const activeIndex = clampActiveIndex(app.state?.sideTelopActiveIndex ?? 0, entries);
  const selectedIndex = clampSelectedIndex(app.state?.sideTelopSelectedIndex, entries, activeIndex);
  app.state.sideTelopSelectedIndex = selectedIndex;
  sideTelopState.entries = entries.map((entry) => ensureString(entry));
  sideTelopState.activeIndex = activeIndex;
  sideTelopState.selectedIndex = selectedIndex;
}

function setSideTelopDialogError(app, message) {
  sideTelopState.dialog.error = message || "";
}

/** 追加・編集のダイアログの要素を受け取ります（SideTelopDialog.vue がマウントしたとき）。 */
export function registerSideTelopDialog(app, element) {
  app.sideTelopDialog = element || null;
}

function openSideTelopDialog(app, mode = "create", editingIndex = null) {
  const dialog = app.sideTelopDialog;
  if (!dialog) return;
  const entries = Array.isArray(app.state?.sideTelopEntries) ? app.state.sideTelopEntries : [];
  const isEditing = mode === "edit" && Number.isInteger(editingIndex) && editingIndex >= 0 && editingIndex < entries.length;
  app.state.sideTelopEditingIndex = isEditing ? editingIndex : null;
  sideTelopState.dialog = {
    editing: isEditing,
    text: isEditing ? ensureString(entries[editingIndex] || "") : "",
    error: ""
  };
  openDialog(app, dialog);
}

function updateSideTelopSelectionUI(app, entriesOverride = null) {
  const entries = Array.isArray(entriesOverride)
    ? entriesOverride
    : Array.isArray(app.state?.sideTelopEntries)
    ? app.state.sideTelopEntries
    : [];
  sideTelopState.selectedIndex = clampSelectedIndex(app.state?.sideTelopSelectedIndex, entries, app.state?.sideTelopActiveIndex);
}

function setSideTelopSelection(app, nextIndex, entriesOverride = null) {
  const entries = Array.isArray(entriesOverride)
    ? entriesOverride
    : Array.isArray(app.state?.sideTelopEntries)
    ? app.state.sideTelopEntries
    : [];
  const selection = clampSelectedIndex(nextIndex, entries, app.state?.sideTelopActiveIndex);
  app.state.sideTelopSelectedIndex = selection;
  updateSideTelopSelectionUI(app, entries);
  return selection;
}

/** 文言を選びます（行を押す・Enter・Space・↑↓）。 */
export function selectSideTelop(app, index) {
  setSideTelopSelection(app, index);
}

/** その文言をディスプレイに出します（「この文言を表示」）。 */
export function activateSideTelop(app, index) {
  const entries = Array.isArray(app.state?.sideTelopEntries) ? [...app.state.sideTelopEntries] : [];
  setSideTelopSelection(app, index, entries);
  persistSideTelops(app, entries, clampActiveIndex(index, entries));
}

export function handleSideTelopAddRequest(app) {
  openSideTelopDialog(app, "create", null);
}

export function handleSideTelopEditRequest(app) {
  const entries = Array.isArray(app.state?.sideTelopEntries) ? app.state.sideTelopEntries : [];
  const selectedIndex = clampSelectedIndex(app.state?.sideTelopSelectedIndex, entries, app.state?.sideTelopActiveIndex);
  if (!Number.isInteger(selectedIndex)) {
    app.toast("テロップを選択してください。", "error");
    return;
  }
  openSideTelopDialog(app, "edit", selectedIndex);
}

export function handleSideTelopDeleteRequest(app) {
  const entries = Array.isArray(app.state?.sideTelopEntries) ? [...app.state.sideTelopEntries] : [];
  const selectedIndex = clampSelectedIndex(app.state?.sideTelopSelectedIndex, entries, app.state?.sideTelopActiveIndex);
  if (!Number.isInteger(selectedIndex)) {
    app.toast("テロップを選択してください。", "error");
    return;
  }
  if (entries.length <= 1) {
    app.toast("少なくとも1件は残してください。", "error");
    return;
  }
  entries.splice(selectedIndex, 1);
  const activeIndex = clampActiveIndex(app.state?.sideTelopActiveIndex ?? 0, entries);
  app.state.sideTelopEditingIndex = null;
  app.state.sideTelopSelectedIndex = clampSelectedIndex(selectedIndex, entries, activeIndex);
  updateSideTelopSelectionUI(app, entries);
  persistSideTelops(app, entries, activeIndex);
}

export function handleSideTelopDialogSubmit(app, event) {
  event?.preventDefault?.();
  const text = ensureString(sideTelopState.dialog.text);
  if (!text) {
    setSideTelopDialogError(app, "テロップの文言を入力してください。");
    app.sideTelopDialog?.querySelector("textarea")?.focus();
    return;
  }
  const entries = Array.isArray(app.state?.sideTelopEntries) ? [...app.state.sideTelopEntries] : [];
  const editingIndex = Number.isInteger(app.state?.sideTelopEditingIndex) ? app.state.sideTelopEditingIndex : -1;
  if (editingIndex >= 0 && editingIndex < entries.length) {
    entries[editingIndex] = text;
  } else {
    entries.push(text);
  }
  const activeIndex = clampActiveIndex(app.state?.sideTelopActiveIndex ?? 0, entries);
  const nextSelection = clampSelectedIndex(editingIndex >= 0 ? editingIndex : entries.length - 1, entries, activeIndex);
  app.state.sideTelopEditingIndex = null;
  app.state.sideTelopSelectedIndex = nextSelection;
  updateSideTelopSelectionUI(app, entries);
  persistSideTelops(app, entries, activeIndex);
  closeSideTelopDialog(app);
}

export function closeSideTelopDialog(app) {
  const dialog = app.sideTelopDialog;
  if (!dialog) return;
  app.state.sideTelopEditingIndex = null;
  setSideTelopDialogError(app, "");
  closeDialog(app, dialog);
}

export function syncSideTelopToChannel(app) {
  startSideTelopListener(app);
}
