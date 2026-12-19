// dictionary.js: ルビ辞書のパネルの動き（選ぶ・追加・編集・有効と無効・削除・再読み込み）です。
// 語句は購読（src/services/ruby-dictionary.js）で受け取り、一覧・選択・読み込み中の表示は computed で求める（dictionaryView）。
// 書き込みは購読にすぐ届き、拒まれたら Firebase が元に戻すので、画面の側で先に変えたり戻したりはしない。
import { computed, effectScope, shallowRef, watch } from "vue";
import { dictionaryState, DICTIONARY_LOADER_STEPS } from "./dictionary-state.js";
import { dictionaryItems, dictionaryCountText, dictionarySelectionSummary } from "./tool-lists-state.js";
import { operatorSession } from "./operator-state.js";
import { showToast } from "./toast-state.js";
import { watchDictionary, readDictionary, saveDictionaryEntries, deleteDictionaryEntries } from "../services/ruby-dictionary.js";
import { normalizeDictionaryEntries, sortDictionaryEntries } from "../../scripts/shared/ruby-dictionary.js";

/** 購読で届いた辞書（まだ届いていなければ null） */
const rawDictionary = shallowRef(null);

/** すべての語句（長い語句から。ルビを付けるとき、長いものを先に当てる） */
export const dictionaryEntries = computed(() => sortDictionaryEntries(normalizeDictionaryEntries(rawDictionary.value || {})));
/** 有効な語句（送出中の表示のルビに使う） */
export const enabledDictionaryEntries = computed(() => dictionaryEntries.value.filter((entry) => entry.enabled));

/** 選んでいる語句（消えた語句は除く） */
const selectedIds = computed(() => {
  const available = new Set(dictionaryEntries.value.map((entry) => entry.uid));
  return dictionaryState.selectedIds.filter((uid) => available.has(uid));
});

/** 一覧・下の操作のバー・読み込み中の表示に出すもの */
export const dictionaryView = computed(() => {
  const entries = dictionaryEntries.value;
  const ids = selectedIds.value;
  const loaded = rawDictionary.value !== null;
  return {
    ready: loaded,
    items: dictionaryItems(entries),
    countText: dictionaryCountText(entries),
    selectedIds: ids,
    selectedId: ids.includes(dictionaryState.focusedId) ? dictionaryState.focusedId : ids[0] || "",
    ...dictionarySelectionSummary(entries, ids),
    loader: {
      visible: operatorSession.isAuthorized && !loaded,
      step: loaded ? DICTIONARY_LOADER_STEPS.length - 1 : operatorSession.isAuthorized ? 2 : 0
    }
  };
});

const entriesById = (ids) => {
  const set = new Set(ids);
  return dictionaryEntries.value.filter((entry) => set.has(entry.uid));
};

/** ダイアログの入力欄などに、描かれたあとで移ります（要素は Vue が描く）。 */
function focusById(id) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

/** 閉じたときにフォーカスを戻す要素（追加・編集・削除の確認） */
const lastFocused = { add: null, edit: null, confirm: null };
function rememberFocus(key) {
  lastFocused[key] = document.activeElement instanceof HTMLElement ? document.activeElement : null;
}
function restoreFocus(key) {
  const element = lastFocused[key];
  lastFocused[key] = null;
  if (element?.isConnected) requestAnimationFrame(() => element.focus());
}

// --- 購読 ------------------------------------------------------------------------

/**
 * ログインしている間、辞書を購読します（テロップ操作を作ったときに1回だけ呼ぶ）。
 * @returns {() => void} 止める
 */
export function initDictionary() {
  const scope = effectScope(true);
  scope.run(() => {
    watch(
      () => operatorSession.isAuthorized,
      (authorized, _previous, onCleanup) => {
        rawDictionary.value = null;
        dictionaryState.selectedIds = [];
        dictionaryState.focusedId = "";
        if (!authorized) return;
        onCleanup(
          watchDictionary(
            (value) => {
              rawDictionary.value = value;
            },
            (error) => console.error("辞書データの購読に失敗しました", error)
          )
        );
      },
      { immediate: true }
    );
  });
  return () => scope.stop();
}

/** 「再読み込み」 */
export async function refreshDictionary() {
  try {
    rawDictionary.value = await readDictionary();
  } catch (error) {
    console.error("辞書の取得に失敗しました", error);
    showToast("辞書の取得に失敗: " + (error?.message || "不明なエラー"), "error");
  }
}

// --- 選ぶ ------------------------------------------------------------------------

/** その語句だけを選びます（行を押す・↑↓）。 */
function select(uid) {
  dictionaryState.selectedIds = uid ? [uid] : [];
  dictionaryState.focusedId = uid || "";
}

/** 選択に足す・外す（チェック・Ctrl/⌘+クリック・Space）。 */
function toggle(uid, checked) {
  if (!uid) return;
  const rest = selectedIds.value.filter((id) => id !== uid);
  dictionaryState.selectedIds = checked ? rest.concat(uid) : rest;
  if (checked) dictionaryState.focusedId = uid;
  else if (dictionaryState.focusedId === uid) dictionaryState.focusedId = rest[0] || "";
}

/** 全選択のチェック。 */
function toggleAll(checked) {
  dictionaryState.selectedIds = checked ? dictionaryEntries.value.map((entry) => entry.uid) : [];
  if (!dictionaryState.selectedIds.includes(dictionaryState.focusedId)) dictionaryState.focusedId = dictionaryState.selectedIds[0] || "";
}

// --- 書く ------------------------------------------------------------------------

/** 書き込み（失敗したら知らせる） */
async function write(task, failure) {
  try {
    await task();
    return true;
  } catch (error) {
    console.error(failure, error);
    showToast(`${failure}: ${error?.message || "不明なエラー"}`, "error");
    return false;
  }
}

/** 選んでいる語句のうち、変えられるものを有効・無効にします。 */
function setEnabled(enabled) {
  const targets = entriesById(selectedIds.value).filter((entry) => entry.enabled !== enabled);
  if (!targets.length) return;
  void write(() => saveDictionaryEntries(targets.map((entry) => ({ ...entry, enabled }))), "状態の更新失敗");
}

// --- 追加 ------------------------------------------------------------------------

/** 「語句を追加」：ダイアログを開く */
export function openDictionaryAddDialog() {
  rememberFocus("add");
  dictionaryState.add = { open: true, term: "", ruby: "" };
  focusById("op-new-term");
}

function closeAdd() {
  if (!dictionaryState.add.open) return;
  dictionaryState.add = { open: false, term: "", ruby: "" };
  restoreFocus("add");
}

/** 追加（同じ語句があれば、そのルビを変えて有効にする） */
async function submitAdd() {
  const term = dictionaryState.add.term.trim();
  const ruby = dictionaryState.add.ruby.trim();
  if (!term || !ruby) return;
  const existing = dictionaryEntries.value.find((entry) => entry.term === term);
  const uid = existing?.uid || crypto.randomUUID();
  if (await write(() => saveDictionaryEntries([{ uid, term, ruby, enabled: true }]), "追加失敗")) closeAdd();
}

// --- 編集 ------------------------------------------------------------------------

/** 編集している語句（ダイアログを開いたときのもの） */
let editing = null;

/** 語句を編集します。uid が無ければ、選んでいる1件（Enter のときは、その行）。 */
function openEdit(uid) {
  const ids = typeof uid === "string" && uid ? [uid] : selectedIds.value.length === 1 ? selectedIds.value : [];
  const entry = entriesById(ids)[0];
  if (!entry) return;
  rememberFocus("edit");
  editing = entry;
  dictionaryState.edit = { open: true, term: entry.term, ruby: entry.ruby, submitting: false };
  focusById("op-dictionary-edit-term");
}

function closeEdit() {
  if (!dictionaryState.edit.open) return;
  editing = null;
  dictionaryState.edit = { open: false, term: "", ruby: "", submitting: false };
  restoreFocus("edit");
}

async function submitEdit() {
  const target = editing;
  if (!target) {
    closeEdit();
    return;
  }
  const term = dictionaryState.edit.term.trim();
  const ruby = dictionaryState.edit.ruby.trim();
  if (!term || !ruby) {
    showToast(term ? "ルビを入力してください。" : "単語を入力してください。", "error");
    focusById(term ? "op-dictionary-edit-ruby" : "op-dictionary-edit-term");
    return;
  }
  if (term === target.term && ruby === target.ruby) {
    closeEdit();
    return;
  }
  if (dictionaryState.edit.submitting) return;
  if (!dictionaryEntries.value.some((entry) => entry.uid === target.uid)) {
    showToast("更新失敗: 対象の単語が見つかりませんでした。", "error");
    return;
  }
  dictionaryState.edit.submitting = true;
  select(target.uid);
  const saved = await write(() => saveDictionaryEntries([{ uid: target.uid, term, ruby, enabled: true }]), "更新失敗");
  dictionaryState.edit.submitting = false;
  if (saved) closeEdit();
}

// --- 削除 ------------------------------------------------------------------------

let resolveConfirm = null;

/** 削除の確認のダイアログの答え（DictionaryDialogs.vue のボタン・Esc・N から）。 */
function answerConfirm(accepted) {
  if (!dictionaryState.confirm.open) return;
  dictionaryState.confirm.open = false;
  const resolve = resolveConfirm;
  resolveConfirm = null;
  restoreFocus("confirm");
  resolve?.(Boolean(accepted));
}

function confirmDelete(description) {
  if (dictionaryState.confirm.open) answerConfirm(false);
  rememberFocus("confirm");
  dictionaryState.confirm = { open: true, title: "辞書から削除", message: description, confirmLabel: "削除する", cancelLabel: "キャンセル" };
  focusById("op-dictionary-confirm-accept-button");
  return new Promise((resolve) => {
    resolveConfirm = resolve;
  });
}

/** 選んでいる語句を削除します（2件以上なら、まとめて）。 */
async function removeSelection() {
  const targets = entriesById(selectedIds.value);
  if (!targets.length) return;
  const message =
    targets.length === 1
      ? `「${targets[0].term}」を辞書から削除します。よろしいですか？`
      : `${targets.length}件の語句を辞書から削除します。よろしいですか？`;
  if (!(await confirmDelete(message))) return;
  const ids = targets.map((entry) => entry.uid);
  dictionaryState.selectedIds = dictionaryState.selectedIds.filter((uid) => !ids.includes(uid));
  await write(() => deleteDictionaryEntries(ids), "削除失敗");
}

/** 一覧と下の操作のバー（tool-lists-state.js の dictionary）に渡す操作 */
export const dictionaryListActions = {
  select,
  toggle,
  toggleAll,
  edit: openEdit,
  remove: () => void removeSelection(),
  removeSelection: () => void removeSelection(),
  enable: () => setEnabled(true),
  disable: () => setEnabled(false)
};

/** ダイアログ（dictionary-state.js）に渡す操作 */
export const dictionaryDialogActions = {
  submitAdd: () => void submitAdd(),
  closeAdd,
  submitEdit: () => void submitEdit(),
  closeEdit,
  answerConfirm
};
