// pickup-panel.js: Pick Up Question 管理パネルの実装です。 Pick Up Question機能の抽選・管理ロジックをまとめています。
import { GENRE_OPTIONS, GENRE_ALL_VALUE } from "../constants.js";
import { pickupQuestionsRef, database, ref, update, get, getQuestionStatusRef } from "../firebase.js";
import { resolveGenreLabel, formatRelative } from "../utils.js";
import { pickupQuestionPath, questionStatusEventPath, questionStatusEntryPath } from "../../shared/rtdb-paths.js";
import { pickupListState, pickupItems, pickupSelectedLabel } from "../../../src/operator/tool-lists-state.js";
import { selectQuestionStatus } from "../question-list-model.js";
import { pickupState, PICKUP_LOADER_STEPS, PICKUP_FILTER_TABS, pickupDeleteMessage } from "../../../src/operator/pickup-state.js";

/** ダイアログの入力欄などに、描かれたあとで移ります（要素は Vue が描くので、そのときに探す）。 */
function focusById(id) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

const ALL_FILTER_VALUE = GENRE_ALL_VALUE;

function isPickupPanelVisible(app) {
  const panel = app?.dom?.pickupPanel;
  return !!(panel && !panel.hasAttribute("hidden"));
}

function showPickupLoader() {
  pickupState.loader.visible = true;
}

function hidePickupLoader() {
  pickupState.loader.visible = false;
}

function maybeShowPickupLoader(app) {
  if (!app || app.pickupLoaderCompleted) {
    return;
  }
  if (isPickupPanelVisible(app)) {
    showPickupLoader();
  }
}

function setPickupLoaderStep(app, stepIndex, { force = false } = {}) {
  if (!app) {
    return;
  }
  const steps = PICKUP_LOADER_STEPS;
  const normalized = Math.max(0, Math.min(stepIndex, steps.length - 1));
  if (!force && normalized < pickupState.loader.step) {
    return;
  }
  pickupState.loader.step = normalized;
  app.pickupLoaderCompleted = normalized >= steps.length - 1;
  if (!app.pickupLoaderCompleted) {
    maybeShowPickupLoader(app);
  }
}

function completePickupLoader(app) {
  if (!app) {
    return;
  }
  setPickupLoaderStep(app, PICKUP_LOADER_STEPS.length - 1, { force: true });
  app.pickupLoaderCompleted = true;
  hidePickupLoader();
}

export function resetPickupLoader(app) {
  if (!app) {
    return;
  }
  app.pickupLoaderCompleted = false;
  setPickupLoaderStep(app, 0, { force: true });
  hidePickupLoader();
}

const PICKUP_DEFAULT_FIELDS = {
  name: "Pick Up Question",
  pickup: true,
  type: "pickup"
};

function normalizeGenreValue(value) {
  const label = resolveGenreLabel(value);
  return label || "その他";
}

function normalizeFilterValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return ALL_FILTER_VALUE;
  }
  if (raw.toLowerCase() === ALL_FILTER_VALUE) {
    return ALL_FILTER_VALUE;
  }
  return normalizeGenreValue(raw);
}

function getFilteredPickupEntries(app) {
  const entries = Array.isArray(app?.pickupEntries) ? app.pickupEntries : [];
  const active = normalizeFilterValue(app?.pickupActiveFilter);
  if (active === ALL_FILTER_VALUE) {
    return entries;
  }
  return entries.filter((entry) => normalizeGenreValue(entry.genre) === active);
}

function createPickupRecord(uid, question, genre, existingRecord = null, timestamp = Date.now()) {
  // 許可されているフィールドのみを保持（正規化により不要なフィールドを除外）
  const ALLOWED_FIELDS = new Set(['uid', 'name', 'question', 'genre', 'pickup', 'type', 'ts', 'updatedAt']);
  const base = existingRecord && typeof existingRecord === "object" ? { ...existingRecord } : {};
  // 既存レコードから許可されているフィールドのみを抽出
  const filteredBase = {};
  Object.keys(base).forEach((key) => {
    if (ALLOWED_FIELDS.has(key)) {
      filteredBase[key] = base[key];
    }
  });
  const defaults = { ...PICKUP_DEFAULT_FIELDS };
  const record = { ...defaults, ...filteredBase };
  record.uid = uid;
  record.question = question;
  record.genre = genre;
  record.pickup = true;
  record.type = "pickup";
  record.name = String(record.name || defaults.name);
  if (!record.ts) {
    record.ts = timestamp;
  }
  record.updatedAt = timestamp;
  return record;
}

function buildPickupLogDetails(uid, question, genre) {
  const normalizedUid = String(uid || "");
  const normalizedGenre = normalizeGenreValue(genre);
  const snippet = String(question || "")
    .replace(/\s+/g, " ")
    .trim();
  const truncated = snippet.length > 40 ? `${snippet.slice(0, 40)}…` : snippet || "—";
  return `UID: ${normalizedUid}, Genre: ${normalizedGenre}, Q: ${truncated}`;
}

function hidePickupAlert() {
  pickupState.alert = "";
}

function showPickupAlert(app, message) {
  pickupState.alert = message || "";
}

function normalizePickupEntry(uid, record) {
  const entry = record && typeof record === "object" ? record : {};
  const normalizedUid = String(uid || entry.uid || "").trim();
  const question = String(entry.question || "").trim();
  if (!normalizedUid || !question) {
    return null;
  }
  const genreLabel = resolveGenreLabel(entry.genre);
  const updatedAt = Number(entry.updatedAt || entry.ts || 0) || 0;
  return {
    uid: normalizedUid,
    question,
    genre: genreLabel,
    updatedAt,
    raw: { ...entry, uid: normalizedUid }
  };
}

function applyPickupSnapshot(app, value) {
  const wasLoaded = !!app.pickupLoaded;
  if (!wasLoaded) {
    setPickupLoaderStep(app, 2);
  }
  const list = [];
  if (Array.isArray(value)) {
    value.forEach((item) => {
      const entry = normalizePickupEntry(item?.uid, item);
      if (entry) {
        list.push(entry);
      }
    });
  } else if (value && typeof value === "object") {
    Object.entries(value).forEach(([uid, record]) => {
      const entry = normalizePickupEntry(uid, record);
      if (entry) {
        list.push(entry);
      }
    });
  }
  list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  app.pickupEntries = list;
  app.pickupLoaded = true;
  syncPickupSelectionFromEntries(app);
  renderPickupList(app);
  if (!wasLoaded) {
    setPickupLoaderStep(app, 3);
    completePickupLoader(app);
  }
}

function ensurePickupSelectionState(app) {
  if (typeof app.pickupSelectedId !== "string") {
    app.pickupSelectedId = "";
  }
  if (!app.pickupSelectedEntry || typeof app.pickupSelectedEntry !== "object") {
    app.pickupSelectedEntry = null;
  }
}

function syncPickupSelectionFromEntries(app) {
  ensurePickupSelectionState(app);
  const entries = Array.isArray(app.pickupEntries) ? app.pickupEntries : [];
  const selectedId = app.pickupSelectedId;
  if (!selectedId) {
    app.pickupSelectedEntry = null;
    return;
  }
  const match = entries.find((entry) => entry.uid === selectedId);
  if (match) {
    app.pickupSelectedEntry = match;
  } else {
    app.pickupSelectedId = "";
    app.pickupSelectedEntry = null;
  }
}

/** 下の操作のバー（PickupActionBar.vue）に、選んでいる質問を出します。 */
function updatePickupActionPanel(app) {
  ensurePickupSelectionState(app);
  const selected = app.pickupSelectedEntry && app.pickupSelectedEntry.uid === app.pickupSelectedId
    ? app.pickupSelectedEntry
    : null;
  const visible = Boolean(selected) && getFilteredPickupEntries(app).some((entry) => entry.uid === selected.uid);
  pickupListState.selectedId = selected ? selected.uid : "";
  pickupListState.selectedLabel = pickupSelectedLabel(selected, visible);
}

/** その質問を選びます（行を押す・↑↓）。 */
export function selectPickupEntry(app, uid) {
  ensurePickupSelectionState(app);
  const entries = Array.isArray(app.pickupEntries) ? app.pickupEntries : [];
  const entry = entries.find((item) => item.uid === uid) || null;
  app.pickupSelectedId = entry ? entry.uid : "";
  app.pickupSelectedEntry = entry;
  updatePickupActionPanel(app);
}

/** 一覧（PickupList.vue）を、絞り込みに合わせて作り直します。 */
export function renderPickupList(app) {
  ensurePickupSelectionState(app);
  pickupListState.items = pickupItems(getFilteredPickupEntries(app), formatRelative);
  pickupListState.ready = Boolean(app.pickupLoaded);
  updatePickupActionPanel(app);
}

function ensurePickupStates(app) {
  ensurePickupSelectionState(app);
  if (!app.pickupEditState) {
    app.pickupEditState = { uid: "", lastFocused: null };
  }
  if (!app.pickupConfirmState) {
    app.pickupConfirmState = { uid: "", lastFocused: null, question: "", genre: "" };
  }
}

export function openPickupAddDialog(app, event) {
  ensurePickupStates(app);
  const trigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : document.activeElement;
  app.pickupAddLastFocused = trigger instanceof HTMLElement ? trigger : null;
  // 打ちかけの質問とジャンルは、閉じても残す（前と同じ）
  pickupState.add.open = true;
  pickupState.add.submitting = false;
  focusById("op-pickup-question");
}

export function closePickupAddDialog(app) {
  if (!pickupState.add.open) {
    return;
  }
  pickupState.add.open = false;
  pickupState.add.submitting = false;
  const lastFocused = app.pickupAddLastFocused;
  app.pickupAddLastFocused = null;
  if (lastFocused instanceof HTMLElement) {
    lastFocused.focus();
  }
}

export function applyInitialPickupState(app) {
  ensurePickupStates(app);
  app.pickupActiveFilter = resolveFilter(app.pickupActiveFilter);
  pickupState.filter = app.pickupActiveFilter;
  hidePickupAlert();
  renderPickupList(app);
}

/**
 * Pick Up Question のパネルを使い始めます。
 * データは質問一覧と同じ購読（event-question-source.js）から受け取る（receivePickupSnapshot）。
 * 以前はパネルでも questions/pickup を購読していて、同じ変更を2回受けていた。
 */
export function startPickupListener(app) {
  setPickupLoaderStep(app, 1);
  app.pickupPanelActive = true;
  if (app.latestPickupSnapshot !== undefined) {
    applyPickupSnapshot(app, app.latestPickupSnapshot || {});
  }
}

export function stopPickupListener(app) {
  app.pickupPanelActive = false;
  app.latestPickupSnapshot = undefined;
}

/** 質問一覧の購読から届いた Pick Up Question を受け取ります。 */
export function receivePickupSnapshot(app, value) {
  app.latestPickupSnapshot = value && typeof value === "object" ? value : {};
  if (app.pickupPanelActive) {
    applyPickupSnapshot(app, app.latestPickupSnapshot);
  }
}

/** Pick Up Question を読めなかったとき。 */
export function handlePickupSnapshotError(app, error) {
  console.error("Failed to subscribe pickup questions", error);
  showPickupAlert(app, "Pick Up Question の取得に失敗しました。");
  hidePickupLoader();
}

function setBusy(target, busy) {
  if (!target) {
    return;
  }
  if (busy) {
    target.setAttribute("disabled", "true");
  } else {
    target.removeAttribute("disabled");
  }
}

export async function fetchPickupQuestions(app) {
  const button = app.dom.pickupRefreshButton;
  setBusy(button, true);
  try {
    const snapshot = await get(pickupQuestionsRef);
    const value = snapshot?.exists?.() && snapshot.exists() ? snapshot.val() || {} : {};
    applyPickupSnapshot(app, value);
    app.toast("最新の質問を読み込みました。", "success");
  } catch (error) {
    console.error("Failed to refresh pickup questions", error);
    app.toast("Pick Up Question の再読み込みに失敗しました。", "error");
  } finally {
    setBusy(button, false);
  }
}

/** 絞り込みの値を、タブにあるもの（無ければ「すべて」）にします。 */
function resolveFilter(value) {
  const next = normalizeFilterValue(value || ALL_FILTER_VALUE);
  return PICKUP_FILTER_TABS.some((tab) => tab.value === next) ? next : ALL_FILTER_VALUE;
}

/** ジャンルで絞り込みます（タブを押す・←→で移る）。 */
export function setPickupFilter(app, value) {
  const next = resolveFilter(value);
  if (next === app.pickupActiveFilter) {
    return;
  }
  app.pickupActiveFilter = next;
  pickupState.filter = next;
  renderPickupList(app);
}

export async function handlePickupFormSubmit(app) {
  ensurePickupStates(app);
  hidePickupAlert();
  const question = pickupState.add.question.trim();
  if (!question) {
    showPickupAlert(app, "質問内容を入力してください。");
    focusById("op-pickup-question");
    return;
  }
  const genre = normalizeGenreValue(pickupState.add.genre);
  pickupState.add.submitting = true;
  try {
    const now = Date.now();
    const uid =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${now}-${Math.random().toString(16).slice(2, 10)}`;
    const record = createPickupRecord(uid, question, genre, null, now);
    const eventIdRaw = app.state?.activeEventId;
    const eventId = eventIdRaw ? String(eventIdRaw).trim() : "";
    const activeChannel = typeof app.getActiveChannel === "function" ? app.getActiveChannel() : null;
    const scheduleId = activeChannel ? String(activeChannel.scheduleId || "").trim() : "";
    // questionStatusへの書き込みはeventIdとscheduleIdが存在する場合のみ
    // eventIdが空文字列やnull/undefinedの場合はスキップ
    // pickupquestionの場合はscheduleIdが必須だが、eventIdがない場合はquestionStatusへの書き込みをスキップ
    const updates = {
      [pickupQuestionPath(uid)]: record
    };
    if (eventId && eventId.length > 0 && scheduleId && scheduleId.length > 0) {
      updates[questionStatusEntryPath(eventId, scheduleId, uid)] = { answered: false, selecting: false, pickup: true, updatedAt: now };
    }
    await update(ref(database), updates);
    app.api?.logAction?.("PICKUP_ADD", buildPickupLogDetails(uid, question, genre));
    pickupState.add.question = "";
    app.pickupSelectedId = uid;
    app.pickupSelectedEntry = {
      uid,
      question,
      genre,
      updatedAt: now,
      raw: { ...record }
    };
    updatePickupActionPanel(app);
    app.toast("Pick Up Question を追加しました。", "success");
    closePickupAddDialog(app);
  } catch (error) {
    console.error("Failed to add pickup question", error);
    app.toast("Pick Up Question の追加に失敗しました。", "error");
    showPickupAlert(app, "Pick Up Question の追加に失敗しました。もう一度お試しください。");
  } finally {
    pickupState.add.submitting = false;
  }
}

export function openPickupEditDialog(app, entry, triggerButton) {
  ensurePickupStates(app);
  const state = app.pickupEditState;
  state.uid = entry.uid;
  state.lastFocused = triggerButton || document.activeElement;
  pickupState.edit = { open: true, question: entry.question, genre: entry.genre, submitting: false };
  focusById("op-pickup-edit-question");
}

export function closePickupEditDialog(app) {
  if (!pickupState.edit.open) {
    return;
  }
  pickupState.edit.open = false;
  pickupState.edit.submitting = false;
  if (app.pickupEditState?.lastFocused instanceof HTMLElement) {
    app.pickupEditState.lastFocused.focus();
  }
  if (app.pickupEditState) {
    app.pickupEditState.uid = "";
    app.pickupEditState.lastFocused = null;
  }
}

export async function handlePickupEditSubmit(app) {
  ensurePickupStates(app);
  const state = app.pickupEditState;
  if (!state?.uid) {
    closePickupEditDialog(app);
    return;
  }
  const question = pickupState.edit.question.trim();
  if (!question) {
    showPickupAlert(app, "質問内容を入力してください。");
    focusById("op-pickup-edit-question");
    return;
  }
  const genre = normalizeGenreValue(pickupState.edit.genre);
  pickupState.edit.submitting = true;
  try {
    const now = Date.now();
    const existing = Array.isArray(app.pickupEntries)
      ? app.pickupEntries.find((entry) => entry.uid === state.uid)
      : null;
    const record = createPickupRecord(state.uid, question, genre, existing?.raw || null, now);
    const eventIdRaw = app.state?.activeEventId;
    const eventId = eventIdRaw ? String(eventIdRaw).trim() : "";
    const activeChannel = typeof app.getActiveChannel === "function" ? app.getActiveChannel() : null;
    const scheduleId = activeChannel ? String(activeChannel.scheduleId || "").trim() : "";
    const updates = {
      [pickupQuestionPath(state.uid)]: record
    };
    // questionStatusへの書き込みはeventIdとscheduleIdが存在する場合のみ
    // eventIdが空文字列やnull/undefinedの場合はスキップ
    // pickupquestionの更新時は現在のscheduleIdに対応するquestionStatusのみを更新
    if (eventId && eventId.length > 0 && scheduleId && scheduleId.length > 0) {
      const statusPath = questionStatusEntryPath(eventId, scheduleId, state.uid);
      // この日程にすでに状態があれば、回答済み・選択中を残して更新日時だけ書き換える
      const statusEntry = selectQuestionStatus(
        app.state?.questionStatusEvent,
        { UID: state.uid, ピックアップ: true },
        { eventId, scheduleId }
      );
      if (statusEntry) {
        updates[`${statusPath}/updatedAt`] = now;
        updates[`${statusPath}/pickup`] = true;
      } else {
        updates[statusPath] = {
          answered: false,
          selecting: false,
          pickup: true,
          updatedAt: now
        };
      }
    }
    await update(ref(database), updates);
    app.api?.logAction?.("PICKUP_UPDATE", buildPickupLogDetails(state.uid, question, genre));
    app.toast("Pick Up Question を更新しました。", "success");
    closePickupEditDialog(app);
  } catch (error) {
    console.error("Failed to update pickup question", error);
    app.toast("Pick Up Question の更新に失敗しました。", "error");
    pickupState.edit.submitting = false;
  }
}

/** 質問を編集します。uid が無ければ、選んでいる質問（Enter・Delete のときは、その行）。 */
export function handlePickupActionEdit(app, uid) {
  ensurePickupSelectionState(app);
  const entries = Array.isArray(app.pickupEntries) ? app.pickupEntries : [];
  const targetId = typeof uid === "string" && uid ? uid : app.pickupSelectedId;
  const entry = entries.find((item) => item.uid === targetId) || null;
  if (!entry) {
    app.toast("編集する質問を選択してください。", "error");
    return;
  }
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  openPickupEditDialog(app, entry, trigger);
}

/** 質問を削除します。uid が無ければ、選んでいる質問（Enter・Delete のときは、その行）。 */
export function handlePickupActionDelete(app, uid) {
  ensurePickupSelectionState(app);
  const entries = Array.isArray(app.pickupEntries) ? app.pickupEntries : [];
  const targetId = typeof uid === "string" && uid ? uid : app.pickupSelectedId;
  const entry = entries.find((item) => item.uid === targetId) || null;
  if (!entry) {
    app.toast("削除する質問を選択してください。", "error");
    return;
  }
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  confirmPickupDelete(app, entry, trigger);
}

export function confirmPickupDelete(app, entry, triggerButton) {
  ensurePickupStates(app);
  const state = app.pickupConfirmState;
  state.uid = entry.uid;
  state.question = entry.question;
  state.genre = entry.genre;
  state.lastFocused = triggerButton || document.activeElement;
  pickupState.confirm = { open: true, message: pickupDeleteMessage(entry.question), submitting: false };
  focusById("op-pickup-confirm-accept-button");
}

export function closePickupConfirmDialog(app) {
  if (!pickupState.confirm.open) {
    return;
  }
  pickupState.confirm.open = false;
  pickupState.confirm.submitting = false;
  const state = app.pickupConfirmState;
  if (state?.lastFocused instanceof HTMLElement) {
    state.lastFocused.focus();
  }
  if (state) {
    state.uid = "";
    state.question = "";
    state.genre = "";
    state.lastFocused = null;
  }
}

export async function handlePickupDelete(app) {
  ensurePickupStates(app);
  const state = app.pickupConfirmState;
  if (!state?.uid) {
    closePickupConfirmDialog(app);
    return;
  }
  pickupState.confirm.submitting = true;
  try {
    const eventIdRaw = app.state?.activeEventId;
    const eventId = eventIdRaw ? String(eventIdRaw).trim() : "";
    // uidが空文字列でないことを確認（空文字列だとルートパスへの更新となり権限エラーになる）
    const trimmedUid = String(state.uid || "").trim();
    if (!trimmedUid) {
      throw new Error("UIDが不明です。");
    }
    const updates = {
      [pickupQuestionPath(trimmedUid)]: null
    };
    // questionStatusへの削除はeventIdが存在する場合のみ
    // eventIdが空文字列やnull/undefinedの場合はスキップ
    // pickupquestionの削除時は、全日程のquestionStatus/${eventId}/${scheduleId}/${uid}から削除する
    if (eventId && eventId.length > 0) {
      const eventStatusRef = ref(database, questionStatusEventPath(eventId));
      try {
        const eventStatusSnapshot = await get(eventStatusRef);
        const eventStatusData = eventStatusSnapshot.val() || {};
        // questionStatus/${eventId}配下のすべてのキーを走査
        // keyがscheduleIdノードの場合（通常質問のUIDではない場合）、その配下のuidを削除
        Object.keys(eventStatusData).forEach((key) => {
          const value = eventStatusData[key];
          // scheduleIdノードの場合は、その配下にuidが含まれる構造になっている
          // 通常質問のUIDノードの場合は、直接statusが含まれる構造（answered, selectingなど）
          const isScheduleIdNode = value && typeof value === "object" &&
            !(value.answered !== undefined || value.selecting !== undefined) &&
            Object.keys(value).some(k => value[k] && typeof value[k] === "object" && (value[k].answered !== undefined || value[k].selecting !== undefined));
          if (isScheduleIdNode && value[trimmedUid]) {
            // このscheduleIdノードの配下からuidを削除
            updates[questionStatusEntryPath(eventId, key, trimmedUid)] = null;
          }
        });
      } catch (error) {
        console.warn("[confirmPickupDelete] Failed to fetch eventStatus for deletion:", error);
        // エラーが発生しても、questions/pickupからの削除は続行
      }
    }
    await update(ref(database), updates);
    app.api?.logAction?.("PICKUP_DELETE", buildPickupLogDetails(state.uid, state.question, state.genre));
    app.toast("Pick Up Question を削除しました。", "success");
    if (app.pickupSelectedId === state.uid) {
      app.pickupSelectedId = "";
      app.pickupSelectedEntry = null;
    }
    closePickupConfirmDialog(app);
    updatePickupActionPanel(app);
  } catch (error) {
    console.error("Failed to delete pickup question", error);
    app.toast("Pick Up Question の削除に失敗しました。", "error");
    pickupState.confirm.submitting = false;
  }
}