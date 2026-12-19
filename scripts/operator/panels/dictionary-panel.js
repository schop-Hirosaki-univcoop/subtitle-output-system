// dictionary-panel.js: ルビ辞書管理パネルのロードと検索、編集操作をまとめたモジュールです。
import { database, dictionaryRef, onValue, ref, set, update, get } from "../firebase.js";
import { DICTIONARY_STATE_KEY } from "../constants.js";
import { escapeHtml } from "../utils.js";
import { normalizeDictionaryEntries } from "../../shared/ruby-dictionary.js";
import { dictionaryEntryPath } from "../../shared/rtdb-paths.js";
import {
  dictionaryListState,
  dictionaryItems,
  dictionaryCountText,
  dictionarySelectionSummary
} from "../../../src/operator/tool-lists-state.js";

const DICTIONARY_LOADER_STEPS = [
  { label: "初期化", message: "辞書パネルを初期化しています…" },
  { label: "データ取得", message: "辞書データを取得しています…" },
  { label: "更新待機", message: "リアルタイム更新を待機しています…" },
  { label: "描画", message: "辞書一覧を描画しています…" },
  { label: "完了", message: "準備が整いました！" }
];

function ensureDictionaryLoader(app) {
  if (!app) {
    return;
  }
  if (typeof app.dictionaryLoaderCurrentStep !== "number") {
    app.dictionaryLoaderCurrentStep = 0;
  }
  if (!app.dictionaryLoaderSetup && app.dom.dictionaryLoaderSteps) {
    app.dom.dictionaryLoaderSteps.innerHTML = DICTIONARY_LOADER_STEPS.map(
      ({ label }, index) => `<li data-step="${index}">${escapeHtml(label)}</li>`
    ).join("");
    app.dictionaryLoaderSetup = true;
  }
}

function isDictionaryPanelVisible(app) {
  const panel = app?.dom?.dictionaryPanel;
  return !!(panel && !panel.hasAttribute("hidden"));
}

function showDictionaryLoader(app) {
  if (app?.dom?.dictionaryLoadingOverlay) {
    app.dom.dictionaryLoadingOverlay.removeAttribute("hidden");
  }
}

function hideDictionaryLoader(app) {
  if (app?.dom?.dictionaryLoadingOverlay) {
    app.dom.dictionaryLoadingOverlay.setAttribute("hidden", "");
  }
}

function maybeShowDictionaryLoader(app) {
  if (!app || app.dictionaryLoaderCompleted) {
    return;
  }
  if (isDictionaryPanelVisible(app)) {
    showDictionaryLoader(app);
  }
}

function setDictionaryLoaderStep(app, stepIndex, { force = false } = {}) {
  if (!app) {
    return;
  }
  ensureDictionaryLoader(app);
  const steps = DICTIONARY_LOADER_STEPS;
  const normalized = Math.max(0, Math.min(stepIndex, steps.length - 1));
  const current = typeof app.dictionaryLoaderCurrentStep === "number" ? app.dictionaryLoaderCurrentStep : 0;
  if (!force && normalized < current) {
    return;
  }
  app.dictionaryLoaderCurrentStep = normalized;
  const { message } = steps[normalized] || steps[0];
  if (app.dom.dictionaryLoadingText) {
    app.dom.dictionaryLoadingText.textContent = message;
  }
  const list = app.dom.dictionaryLoaderSteps;
  if (list) {
    const items = list.querySelectorAll("li");
    items.forEach((item, index) => {
      item.classList.toggle("current", index === normalized);
      item.classList.toggle("done", index < normalized);
    });
  }
  app.dictionaryLoaderCompleted = normalized >= steps.length - 1;
  if (!app.dictionaryLoaderCompleted) {
    maybeShowDictionaryLoader(app);
  }
}

function completeDictionaryLoader(app) {
  if (!app) {
    return;
  }
  setDictionaryLoaderStep(app, DICTIONARY_LOADER_STEPS.length - 1, { force: true });
  app.dictionaryLoaderCompleted = true;
  hideDictionaryLoader(app);
}

export function resetDictionaryLoader(app) {
  if (!app) {
    return;
  }
  app.dictionaryLoaderSetup = app.dictionaryLoaderSetup && !!app.dom.dictionaryLoaderSteps;
  app.dictionaryLoaderCompleted = false;
  ensureDictionaryLoader(app);
  setDictionaryLoaderStep(app, 0, { force: true });
  hideDictionaryLoader(app);
}

function generateDictionaryUid() {
  const cryptoObj = globalThis.crypto || globalThis.msCrypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  const chars = "abcdef0123456789";
  let seed = "";
  for (let i = 0; i < 32; i += 1) {
    seed += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `dic_${seed}`;
}

function snapshotDictionaryEntries(app) {
  return Array.isArray(app.dictionaryData)
    ? app.dictionaryData.map((entry) => ({ ...entry }))
    : [];
}

function buildDictionaryPayload(entries, timestamp = Date.now()) {
  if (!Array.isArray(entries) || !entries.length) {
    return {};
  }
  return entries.reduce((acc, entry) => {
    if (!entry || !entry.uid) {
      return acc;
    }
    acc[entry.uid] = {
      uid: entry.uid,
      term: entry.term,
      ruby: entry.ruby,
      enabled: !!entry.enabled,
      updatedAt: timestamp
    };
    return acc;
  }, {});
}

async function revertDictionarySnapshot(app, previousEntries) {
  const normalized = Array.isArray(previousEntries)
    ? previousEntries.map((entry) => ({ ...entry }))
    : [];
  applyDictionarySnapshot(app, normalized);
  const payload = buildDictionaryPayload(normalized);
  if (Object.keys(payload).length) {
    await set(dictionaryRef, payload);
  } else {
    await set(dictionaryRef, {});
  }
}

function ensureDictionaryConfirm(app) {
  if (!app || app.dictionaryConfirmSetup) {
    return;
  }
  const dialog = app.dom.dictionaryConfirmDialog;
  if (!dialog) {
    return;
  }
  const cancelTargets = new Set();
  if (app.dom.dictionaryConfirmCancelButton) {
    cancelTargets.add(app.dom.dictionaryConfirmCancelButton);
  }
  dialog.querySelectorAll("[data-dialog-dismiss]").forEach((element) => {
    if (element instanceof HTMLElement) {
      cancelTargets.add(element);
    }
  });
  const handleCancel = (event) => {
    event.preventDefault();
    finishDictionaryConfirm(app, false);
  };
  cancelTargets.forEach((element) => {
    element.addEventListener("click", handleCancel);
  });
  if (app.dom.dictionaryConfirmAcceptButton) {
    app.dom.dictionaryConfirmAcceptButton.addEventListener("click", (event) => {
      event.preventDefault();
      finishDictionaryConfirm(app, true);
    });
  }
  dialog.addEventListener("keydown", (event) => {
    // 入力欄に入力中はESC以外の単キーボードショートカット（修飾キーを使わないもの、Shiftを使うもの）は反応しないようにする
    const activeElement = document.activeElement;
    const isInputFocused = activeElement && (
      activeElement.tagName === "INPUT" ||
      activeElement.tagName === "TEXTAREA" ||
      activeElement.isContentEditable
    );
    
    // ESCキーは常に有効（フルスクリーン解除などで使用されるため）
    if (event.key === "Escape") {
      event.preventDefault();
      finishDictionaryConfirm(app, false);
      return;
    }
    
    // 入力欄にフォーカスがある場合は、単キーボードショートカットを無効化
    if (isInputFocused && !event.ctrlKey && !event.metaKey && !event.altKey) {
      return;
    }
    
    // N でダイアログを閉じる（ESCはフルスクリーン解除で使用されるため、Chromeのショートカットと競合しないようにNを使用）
    if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      finishDictionaryConfirm(app, false);
    }
  });
  app.dictionaryConfirmSetup = true;
}

function openDictionaryConfirm(app) {
  const dialog = app.dom.dictionaryConfirmDialog;
  if (!dialog) {
    return;
  }
  const state = app.dictionaryConfirmState || (app.dictionaryConfirmState = { resolver: null, lastFocused: null });
  state.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.removeAttribute("hidden");
  const focusTarget = app.dom.dictionaryConfirmAcceptButton || dialog.querySelector("button");
  if (focusTarget instanceof HTMLElement) {
    requestAnimationFrame(() => focusTarget.focus());
  }
}

function finishDictionaryConfirm(app, result) {
  const dialog = app.dom.dictionaryConfirmDialog;
  if (!dialog) {
    return;
  }
  if (!dialog.hasAttribute("hidden")) {
    dialog.setAttribute("hidden", "");
  }
  const state = app.dictionaryConfirmState || (app.dictionaryConfirmState = { resolver: null, lastFocused: null });
  const resolver = state.resolver;
  state.resolver = null;
  const toFocus = state.lastFocused;
  state.lastFocused = null;
  if (toFocus && typeof toFocus.focus === "function") {
    requestAnimationFrame(() => toFocus.focus());
  }
  if (typeof resolver === "function") {
    resolver(result);
  }
}

async function confirmDictionaryAction(app, { title = "確認", description = "", confirmLabel = "削除する", cancelLabel = "キャンセル" } = {}) {
  ensureDictionaryConfirm(app);
  const dialog = app.dom.dictionaryConfirmDialog;
  if (!dialog) {
    if (typeof app.confirmAction === "function") {
      return await app.confirmAction({ title, description, confirmLabel, cancelLabel, tone: "danger" });
    }
    return false;
  }
  const state = app.dictionaryConfirmState || (app.dictionaryConfirmState = { resolver: null, lastFocused: null });
  if (state.resolver) {
    finishDictionaryConfirm(app, false);
  }
  if (app.dom.dictionaryConfirmTitle) {
    app.dom.dictionaryConfirmTitle.textContent = title || "確認";
  }
  if (app.dom.dictionaryConfirmMessage) {
    app.dom.dictionaryConfirmMessage.textContent = description || "";
  }
  if (app.dom.dictionaryConfirmAcceptButton) {
    app.dom.dictionaryConfirmAcceptButton.textContent = confirmLabel || "削除する";
  }
  if (app.dom.dictionaryConfirmCancelButton) {
    app.dom.dictionaryConfirmCancelButton.textContent = cancelLabel || "キャンセル";
  }
  openDictionaryConfirm(app);
  return await new Promise((resolve) => {
    state.resolver = resolve;
  });
}

function getDictionaryEditState(app) {
  if (!app.dictionaryEditState) {
    app.dictionaryEditState = { uid: "", originalTerm: "", originalRuby: "", submitting: false, lastFocused: null };
  }
  return app.dictionaryEditState;
}

function ensureDictionaryEditDialog(app) {
  if (!app || app.dictionaryEditSetup) {
    return;
  }
  const dialog = app.dom.dictionaryEditDialog;
  if (!dialog) {
    return;
  }
  dialog.querySelectorAll("[data-dialog-dismiss]").forEach((element) => {
    if (element instanceof HTMLElement) {
      element.addEventListener("click", (event) => {
        event.preventDefault();
        closeDictionaryEditDialog(app);
      });
    }
  });
  dialog.addEventListener("keydown", (event) => {
    // 入力欄に入力中はESC以外の単キーボードショートカット（修飾キーを使わないもの、Shiftを使うもの）は反応しないようにする
    const activeElement = document.activeElement;
    const isInputFocused = activeElement && (
      activeElement.tagName === "INPUT" ||
      activeElement.tagName === "TEXTAREA" ||
      activeElement.isContentEditable
    );
    
    // ESCキーは常に有効（フルスクリーン解除などで使用されるため）
    if (event.key === "Escape") {
      event.preventDefault();
      closeDictionaryEditDialog(app);
      return;
    }
    
    // 入力欄にフォーカスがある場合は、単キーボードショートカットを無効化
    if (isInputFocused && !event.ctrlKey && !event.metaKey && !event.altKey) {
      return;
    }
    
    // N でダイアログを閉じる（ESCはフルスクリーン解除で使用されるため、Chromeのショートカットと競合しないようにNを使用）
    if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      closeDictionaryEditDialog(app);
    }
  });
  app.dictionaryEditSetup = true;
}

export function closeDictionaryEditDialog(app, eventOrOptions) {
  let restoreFocus = true;
  if (eventOrOptions instanceof Event) {
    eventOrOptions.preventDefault?.();
  } else if (eventOrOptions && typeof eventOrOptions === "object") {
    if (eventOrOptions.restoreFocus === false) {
      restoreFocus = false;
    }
  }
  const dialog = app.dom.dictionaryEditDialog;
  if (!dialog) {
    return;
  }
  if (!dialog.hasAttribute("hidden")) {
    dialog.setAttribute("hidden", "");
  }
  const state = getDictionaryEditState(app);
  state.uid = "";
  state.originalTerm = "";
  state.originalRuby = "";
  state.submitting = false;
  const form = app.dom.dictionaryEditForm;
  if (form instanceof HTMLFormElement) {
    form.reset();
  } else {
    if (app.dom.dictionaryEditTermInput) {
      app.dom.dictionaryEditTermInput.value = "";
    }
    if (app.dom.dictionaryEditRubyInput) {
      app.dom.dictionaryEditRubyInput.value = "";
    }
  }
  if (app.dom.dictionaryEditSaveButton) {
    app.dom.dictionaryEditSaveButton.disabled = false;
  }
  if (app.dom.dictionaryEditCancelButton) {
    app.dom.dictionaryEditCancelButton.disabled = false;
  }
  const toFocus = restoreFocus ? state.lastFocused : null;
  state.lastFocused = null;
  if (toFocus && typeof toFocus.focus === "function") {
    requestAnimationFrame(() => toFocus.focus());
  }
}

/** 語句を編集します。uid が無ければ、選んでいる1件（Enter のときは、その行）。 */
export function handleDictionaryEdit(app, uid) {
  const entry = typeof uid === "string" && uid
    ? getDictionaryEntriesByIds(app, [uid])[0] || null
    : getSingleSelectedEntry(app);
  if (!entry) {
    return;
  }
  ensureDictionaryEditDialog(app);
  const dialog = app.dom.dictionaryEditDialog;
  const termInput = app.dom.dictionaryEditTermInput;
  const rubyInput = app.dom.dictionaryEditRubyInput;
  if (!dialog || !(termInput instanceof HTMLInputElement) || !(rubyInput instanceof HTMLInputElement)) {
    return;
  }
  const state = getDictionaryEditState(app);
  state.uid = entry.uid;
  state.originalTerm = entry.term;
  state.originalRuby = entry.ruby;
  state.submitting = false;
  state.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  termInput.value = entry.term;
  rubyInput.value = entry.ruby;
  if (app.dom.dictionaryEditSaveButton) {
    app.dom.dictionaryEditSaveButton.disabled = false;
  }
  if (app.dom.dictionaryEditCancelButton) {
    app.dom.dictionaryEditCancelButton.disabled = false;
  }
  dialog.removeAttribute("hidden");
  requestAnimationFrame(() => termInput.focus());
}

export async function handleDictionaryEditSubmit(app, event) {
  event?.preventDefault?.();
  ensureDictionaryEditDialog(app);
  const state = getDictionaryEditState(app);
  if (!state.uid) {
    closeDictionaryEditDialog(app);
    return;
  }
  const termInput = app.dom.dictionaryEditTermInput;
  const rubyInput = app.dom.dictionaryEditRubyInput;
  if (!(termInput instanceof HTMLInputElement) || !(rubyInput instanceof HTMLInputElement)) {
    closeDictionaryEditDialog(app);
    return;
  }
  const saveButton = app.dom.dictionaryEditSaveButton;
  const cancelButton = app.dom.dictionaryEditCancelButton;
  const term = termInput.value.trim();
  const ruby = rubyInput.value.trim();
  if (!term) {
    app.toast("単語を入力してください。", "error");
    termInput.focus();
    return;
  }
  if (!ruby) {
    app.toast("ルビを入力してください。", "error");
    rubyInput.focus();
    return;
  }
  if (term === state.originalTerm && ruby === state.originalRuby) {
    closeDictionaryEditDialog(app);
    return;
  }
  if (state.submitting) {
    return;
  }
  state.submitting = true;
  if (saveButton) {
    saveButton.disabled = true;
  }
  if (cancelButton) {
    cancelButton.disabled = true;
  }
  let previousEntries = null;
  let appliedRealtime = false;
  const targetUid = state.uid;
  try {
    if (!Array.isArray(app.dictionaryData) || !app.dictionaryData.length) {
      throw new Error("辞書データが読み込まれていません。");
    }
    app.dictionarySelectedId = targetUid;
    previousEntries = snapshotDictionaryEntries(app);
    const hasTarget = previousEntries.some((entry) => entry.uid === targetUid);
    if (!hasTarget) {
      throw new Error("対象の単語が見つかりませんでした。");
    }
    const updatedEntries = previousEntries.map((entry) =>
      entry.uid === targetUid ? { ...entry, term, ruby, enabled: true } : entry
    );
    applyDictionarySnapshot(app, updatedEntries);
    appliedRealtime = true;
    await update(ref(database), {
      [dictionaryEntryPath(targetUid)]: {
        uid: targetUid,
        term,
        ruby,
        enabled: true,
        updatedAt: Date.now()
      }
    });
    const result = await app.api.apiPost({ action: "updateTerm", uid: targetUid, term, ruby });
    if (!result?.success) {
      throw new Error(result?.error || "更新に失敗しました。");
    }
    closeDictionaryEditDialog(app);
  } catch (error) {
    if (appliedRealtime && previousEntries) {
      try {
        await revertDictionarySnapshot(app, previousEntries);
      } catch (revertError) {
        console.error("辞書の状態復元に失敗しました", revertError);
      }
    }
    console.error("辞書のリアルタイム更新に失敗しました", error);
    app.toast("更新失敗: " + (error?.message || "不明なエラー"), "error");
  } finally {
    state.submitting = false;
    if (saveButton) {
      saveButton.disabled = false;
    }
    if (cancelButton) {
      cancelButton.disabled = false;
    }
  }
}

function sortDictionaryEntries(entries) {
  return [...entries].sort((a, b) => {
    const lenDiff = b.term.length - a.term.length;
    if (lenDiff !== 0) {
      return lenDiff;
    }
    const rubyDiff = b.ruby.length - a.ruby.length;
    if (rubyDiff !== 0) {
      return rubyDiff;
    }
    return a.term.localeCompare(b.term, "ja");
  });
}

function ensureDictionaryBatchSet(app) {
  if (!(app.dictionaryBatchSelection instanceof Set)) {
    app.dictionaryBatchSelection = new Set();
  }
  return app.dictionaryBatchSelection;
}

function getDictionaryEntriesByIds(app, ids) {
  const list = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const idSet = new Set(ids || []);
  if (!idSet.size) return [];
  return list.filter((entry) => idSet.has(entry.uid));
}

/** 選んでいる語句（1件だけのとき）。2件以上・0件なら null */
function getSingleSelectedEntry(app) {
  const batch = ensureDictionaryBatchSet(app);
  if (batch.size !== 1) return null;
  const [uid] = batch;
  return getDictionaryEntriesByIds(app, [uid])[0] || null;
}

/** 一覧の行（DictionaryList.vue）を作り直します。語句が変わったときだけ呼ぶ。 */
function syncDictionaryItems(app) {
  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  dictionaryListState.items = dictionaryItems(entries);
  dictionaryListState.countText = dictionaryCountText(entries);
}

/** 選択と、下の操作のバー（DictionaryActionBar.vue）を合わせます。 */
function updateDictionarySelectionState(app) {
  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const selectedIds = Array.from(ensureDictionaryBatchSet(app));
  const summary = dictionarySelectionSummary(entries, selectedIds);
  dictionaryListState.selectedIds = selectedIds;
  dictionaryListState.selectedId = app.dictionarySelectedId || "";
  dictionaryListState.selectedLabel = summary.selectedLabel;
  dictionaryListState.canEnable = summary.canEnable;
  dictionaryListState.canDisable = summary.canDisable;
  dictionaryListState.allSelected = summary.allSelected;
  dictionaryListState.someSelected = summary.someSelected;
}

/** 一覧と選択を空にします（ログアウトなど。dictionaryData は呼ぶ側で空にする）。 */
export function clearDictionaryList(app) {
  ensureDictionaryBatchSet(app).clear();
  app.dictionarySelectedId = "";
  syncDictionaryItems(app);
  dictionaryListState.ready = false;
  updateDictionarySelectionState(app);
}

/** その語句だけを選びます（行を押す・↑↓）。 */
export function selectDictionaryEntry(app, uid) {
  const batch = ensureDictionaryBatchSet(app);
  batch.clear();
  if (uid) batch.add(uid);
  app.dictionarySelectedId = uid || "";
  updateDictionarySelectionState(app);
}

/** 選択に足す・外す（チェック・Ctrl/⌘+クリック・Space）。 */
export function toggleDictionaryEntry(app, uid, checked) {
  if (!uid) return;
  const batch = ensureDictionaryBatchSet(app);
  if (checked) {
    batch.add(uid);
    app.dictionarySelectedId = uid;
  } else {
    batch.delete(uid);
    if (app.dictionarySelectedId === uid) {
      const [next] = batch;
      app.dictionarySelectedId = next || "";
    }
  }
  updateDictionarySelectionState(app);
}

/** 全選択のチェック。 */
export function toggleAllDictionaryEntries(app, checked) {
  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const batch = ensureDictionaryBatchSet(app);
  batch.clear();
  if (checked) {
    entries.forEach((entry) => batch.add(entry.uid));
  }
  if (!batch.has(app.dictionarySelectedId)) {
    const [first] = batch;
    app.dictionarySelectedId = first || "";
  }
  updateDictionarySelectionState(app);
}

async function setDictionaryEntriesEnabled(app, uids, enabled) {
  if (!Array.isArray(uids) || !uids.length) {
    return;
  }
  const unique = Array.from(new Set(uids.filter(Boolean)));
  if (!unique.length) {
    return;
  }
  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const entryMap = new Map(entries.map((entry) => [entry.uid, entry]));
  const targets = unique
    .map((uid) => entryMap.get(uid))
    .filter((entry) => !!entry);
  if (!targets.length) {
    app.toast("対象の語句が見つかりません。", "error");
    return;
  }

  const previousEntries = snapshotDictionaryEntries(app);
  const now = Date.now();
  const updatePaths = {};
  const uniqueSet = new Set(unique);
  const nextEntries = entries.map((entry) => {
    if (!uniqueSet.has(entry.uid)) {
      return entry;
    }
    const next = { ...entry, enabled: !!enabled };
    updatePaths[dictionaryEntryPath(entry.uid)] = {
      uid: entry.uid,
      term: entry.term,
      ruby: entry.ruby,
      enabled: !!enabled,
      updatedAt: now
    };
    return next;
  });

  let appliedRealtime = false;
  try {
    applyDictionarySnapshot(app, nextEntries);
    appliedRealtime = true;
    await update(ref(database), updatePaths);
    const action = unique.length > 1 ? "batchToggleTerms" : "toggleTerm";
    const payload = unique.length > 1
      ? { action: "batchToggleTerms", uids: unique, enabled }
      : { action: "toggleTerm", uid: unique[0], enabled };
    const result = await app.api.apiPost(payload);
    if (!result?.success) {
      throw new Error(result?.error || "辞書の更新に失敗しました。");
    }
  } catch (error) {
    console.error("辞書の状態更新に失敗しました", error);
    app.toast("状態の更新失敗: " + (error?.message || "不明なエラー"), "error");
    if (appliedRealtime) {
      try {
        await revertDictionarySnapshot(app, previousEntries);
      } catch (revertError) {
        console.error("辞書の状態復元に失敗しました", revertError);
      }
    }
  }
}

async function deleteDictionaryEntries(app, uids) {
  if (!Array.isArray(uids) || !uids.length) {
    return;
  }
  const unique = Array.from(new Set(uids.filter(Boolean)));
  if (!unique.length) {
    return;
  }
  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const uniqueSet = new Set(unique);
  const targets = entries.filter((entry) => uniqueSet.has(entry.uid));
  if (!targets.length) {
    app.toast("削除対象の語句が見つかりません。", "error");
    return;
  }

  const previousEntries = snapshotDictionaryEntries(app);
  const updates = unique.reduce((acc, uid) => {
    const normalized = uid ? String(uid) : "";
    if (normalized) {
      acc[dictionaryEntryPath(normalized)] = null;
    }
    return acc;
  }, {});

  const nextEntries = entries.filter((entry) => !uniqueSet.has(entry.uid));
  let appliedRealtime = false;

  try {
    applyDictionarySnapshot(app, nextEntries);
    appliedRealtime = true;
    await update(ref(database), updates);
    // 1件でも batchDeleteTerms を使う。上で先に DB から消しているので、GAS の deleteTerm は
    // 「見つからない」とエラーにし、画面が削除を取り消してしまっていた（batchDeleteTerms は、無いものは飛ばして成功にする）
    const result = await app.api.apiPost({ action: "batchDeleteTerms", uids: unique });
    if (!result?.success) {
      throw new Error(result?.error || "辞書の削除に失敗しました。");
    }
  } catch (error) {
    console.error("辞書の削除に失敗しました", error);
    app.toast("削除失敗: " + (error?.message || "不明なエラー"), "error");
    if (appliedRealtime) {
      try {
        await revertDictionarySnapshot(app, previousEntries);
      } catch (revertError) {
        console.error("辞書の状態復元に失敗しました", revertError);
      }
    }
  }
}

function applyDictionarySnapshot(app, rawEntries) {
  const wasLoaded = !!app.dictionaryLoaded;
  if (!wasLoaded) {
    setDictionaryLoaderStep(app, 3);
  }
  const normalized = normalizeDictionaryEntries(rawEntries);
  const sorted = sortDictionaryEntries(normalized);
  const availableIds = new Set(sorted.map((entry) => entry.uid));
  const batch = ensureDictionaryBatchSet(app);
  Array.from(batch).forEach((uid) => {
    if (!availableIds.has(uid)) {
      batch.delete(uid);
    }
  });
  if (!availableIds.has(app.dictionarySelectedId)) {
    const [first] = batch;
    app.dictionarySelectedId = first || "";
  }
  app.dictionaryData = sorted;
  app.dictionaryEntries = sorted.filter((entry) => entry.enabled);
  syncDictionaryItems(app);
  dictionaryListState.ready = true;
  updateDictionarySelectionState(app);
  app.dictionaryLoaded = true;
  if (typeof app.refreshRenderSummary === "function") {
    app.refreshRenderSummary();
  }
  if (!wasLoaded) {
    completeDictionaryLoader(app);
  }
  return sorted;
}

export async function fetchDictionary(app) {
  setDictionaryLoaderStep(app, 1);
  try {
    const snapshot = await get(dictionaryRef);
    const exists = snapshot && typeof snapshot.exists === 'function' ? snapshot.exists() : false;
    const payload = exists ? snapshot.val() : {};
    applyDictionarySnapshot(app, payload);
  } catch (error) {
    console.error('辞書の取得に失敗しました', error);
    app.toast('辞書の取得に失敗: ' + (error?.message || '不明なエラー'), 'error');
  }
}

export function startDictionaryListener(app) {
  if (app.dictionaryUnsubscribe) {
    app.dictionaryUnsubscribe();
    app.dictionaryUnsubscribe = null;
  }
  setDictionaryLoaderStep(app, 2);
  app.dictionaryUnsubscribe = onValue(
    dictionaryRef,
    (snapshot) => {
      applyDictionarySnapshot(app, snapshot.val() || {});
    },
    (error) => {
      console.error("辞書データの購読に失敗しました", error);
    }
  );
}

export function stopDictionaryListener(app) {
  if (app.dictionaryUnsubscribe) {
    app.dictionaryUnsubscribe();
    app.dictionaryUnsubscribe = null;
  }
}

export function applyInitialDictionaryState(app) {
  let saved = "0";
  try {
    saved = localStorage.getItem(DICTIONARY_STATE_KEY) || "0";
  } catch (error) {
    saved = "0";
  }
  app.preferredDictionaryOpen = saved === "1";
  toggleDictionaryDrawer(app, false, false);
}

export function toggleDictionaryDrawer(app, force, persist = true) {
  const body = document.body;
  if (!body) return;
  const currentOpen = body.classList.contains("dictionary-open");
  const nextOpen = typeof force === "boolean" ? force : !currentOpen;
  body.classList.toggle("dictionary-open", nextOpen);
  body.classList.toggle("dictionary-collapsed", !nextOpen);
  if (app.dom.dictionaryPanel) {
    if (nextOpen) {
      app.dom.dictionaryPanel.removeAttribute("hidden");
    } else {
      app.dom.dictionaryPanel.setAttribute("hidden", "");
    }
  }
  if (app.dom.dictionaryToggle) {
    app.dom.dictionaryToggle.setAttribute("aria-expanded", String(nextOpen));
    app.dom.dictionaryToggle.setAttribute(
      "aria-label",
      nextOpen ? "ルビ辞書管理を閉じる" : "ルビ辞書管理を開く"
    );
  }
  if (persist) {
    try {
      localStorage.setItem(DICTIONARY_STATE_KEY, nextOpen ? "1" : "0");
    } catch (error) {
      console.debug("dictionary toggle state not persisted", error);
    }
    app.preferredDictionaryOpen = nextOpen;
  }
  if (!nextOpen) {
    hideDictionaryLoader(app);
  } else if (!app.dictionaryLoaded) {
    maybeShowDictionaryLoader(app);
  } else {
    hideDictionaryLoader(app);
  }
  if (nextOpen && app.isAuthorized && !app.dictionaryLoaded) {
    fetchDictionary(app).catch((error) => console.error("辞書の読み込みに失敗しました", error));
  }
}

/**
 * 「語句を追加」のダイアログを開きます（パネルの追加は、見出しのボタンからダイアログで行う。ほかのパネルと同じ）。
 */
export function openDictionaryAddDialog(app, event) {
  const dialog = app.dom.dictionaryAddDialog;
  if (!dialog) return;
  if (!app.dictionaryAddDialogSetup) {
    // 背景・キャンセルを押す／Esc で閉じる
    dialog.addEventListener("click", (clickEvent) => {
      const target = clickEvent.target instanceof HTMLElement ? clickEvent.target : null;
      if (target?.dataset.dialogDismiss) {
        clickEvent.preventDefault();
        closeDictionaryAddDialog(app);
      }
    });
    dialog.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key === "Escape") {
        keyEvent.preventDefault();
        closeDictionaryAddDialog(app);
      }
    });
    app.dictionaryAddDialogSetup = true;
  }
  const trigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : document.activeElement;
  app.dictionaryAddLastFocused = trigger instanceof HTMLElement ? trigger : null;
  dialog.hidden = false;
  app.dom.newTermInput?.focus();
}

export function closeDictionaryAddDialog(app) {
  const dialog = app.dom.dictionaryAddDialog;
  if (!dialog || dialog.hidden) return;
  dialog.hidden = true;
  app.dom.addTermForm?.reset();
  const lastFocused = app.dictionaryAddLastFocused;
  app.dictionaryAddLastFocused = null;
  if (lastFocused instanceof HTMLElement) lastFocused.focus();
}

export async function addTerm(app, event) {
  event.preventDefault();
  const term = app.dom.newTermInput?.value.trim();
  const ruby = app.dom.newRubyInput?.value.trim();
  if (!term || !ruby) return;

  const entries = Array.isArray(app.dictionaryData) ? app.dictionaryData : [];
  const previousEntries = snapshotDictionaryEntries(app);
  const existing = entries.find((entry) => entry.term === term);
  const uid = existing?.uid || generateDictionaryUid();
  const now = Date.now();
  const nextEntry = { uid, term, ruby, enabled: true };
  let appliedRealtime = false;

  try {
    const nextEntries = existing
      ? entries.map((entry) => (entry.uid === uid ? { ...nextEntry } : entry))
      : entries.concat(nextEntry);
    applyDictionarySnapshot(app, nextEntries);
    appliedRealtime = true;
    await update(ref(database), {
      [dictionaryEntryPath(uid)]: { ...nextEntry, updatedAt: now }
    });
    if (app.dom.newTermInput) app.dom.newTermInput.value = "";
    if (app.dom.newRubyInput) app.dom.newRubyInput.value = "";
    closeDictionaryAddDialog(app);
    const result = await app.api.apiPost({ action: "addTerm", term, ruby, uid });
    if (!result?.success) {
      throw new Error(result?.error || "辞書の更新に失敗しました。");
    }
  } catch (error) {
    console.error("辞書の追加に失敗しました", error);
    app.toast("追加失敗: " + (error?.message || "不明なエラー"), "error");
    if (appliedRealtime) {
      try {
        await revertDictionarySnapshot(app, previousEntries);
      } catch (revertError) {
        console.error("辞書の状態復元に失敗しました", revertError);
      }
    }
  }
}

/** 選んでいる語句のうち、無効のものを有効にします。 */
export async function handleDictionaryEnable(app) {
  const targets = getDictionaryEntriesByIds(app, Array.from(ensureDictionaryBatchSet(app)))
    .filter((entry) => !entry.enabled);
  if (!targets.length) {
    return;
  }
  await setDictionaryEntriesEnabled(app, targets.map((entry) => entry.uid), true);
}

/** 選んでいる語句のうち、有効のものを無効にします。 */
export async function handleDictionaryDisable(app) {
  const targets = getDictionaryEntriesByIds(app, Array.from(ensureDictionaryBatchSet(app)))
    .filter((entry) => entry.enabled);
  if (!targets.length) {
    return;
  }
  await setDictionaryEntriesEnabled(app, targets.map((entry) => entry.uid), false);
}

/** 選んでいる語句を削除します（2件以上なら、まとめて削除）。 */
export async function handleDictionaryDelete(app) {
  if (ensureDictionaryBatchSet(app).size > 1) {
    await handleDictionaryBatchDelete(app);
    return;
  }
  const entry = getSingleSelectedEntry(app);
  if (!entry) {
    return;
  }
  const confirmed = await confirmDictionaryAction(app, {
    title: "辞書から削除",
    description: `「${entry.term}」を辞書から削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル"
  });
  if (!confirmed) {
    return;
  }
  ensureDictionaryBatchSet(app).delete(entry.uid);
  updateDictionarySelectionState(app);
  await deleteDictionaryEntries(app, [entry.uid]);
}

export async function handleDictionaryBatchDelete(app) {
  const batch = ensureDictionaryBatchSet(app);
  const ids = Array.from(batch);
  if (!ids.length) {
    return;
  }
  const entries = getDictionaryEntriesByIds(app, ids);
  const confirmed = await confirmDictionaryAction(app, {
    title: "選択した語句を削除",
    description: `${entries.length}件の語句を辞書から削除します。よろしいですか？`,
    confirmLabel: "削除する",
    cancelLabel: "キャンセル"
  });
  if (!confirmed) {
    return;
  }
  batch.clear();
  updateDictionarySelectionState(app);
  await deleteDictionaryEntries(app, ids);
}
