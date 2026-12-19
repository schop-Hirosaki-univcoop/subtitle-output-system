// pickup.js: Pick Up Question のパネルの動き（絞り込み・選ぶ・追加・編集・削除・再読み込み）です。
// 一覧は、質問の一覧と同じ購読（operator-state.js の questionSources）から computed で求める。
// 画面（PickupFilters・PickupList・PickupActionBar・PickupAddDialog・PickupDialogs）は pickupState と pickupView を読む。
import { computed } from "vue";
import { pickupState, PICKUP_LOADER_STEPS, PICKUP_FILTER_TABS, pickupDeleteMessage } from "./pickup-state.js";
import { pickupItems, pickupSelectedLabel } from "./tool-lists-state.js";
import { operatorState, operatorSession, questionSources } from "./operator-state.js";
import { activeChannel } from "./telop-view.js";
import { showToast } from "./toast-state.js";
import { gasApi } from "../services/gas-api.js";
import { readPickupQuestions, savePickupQuestion, deletePickupQuestion } from "../services/pickup-questions.js";
import {
  buildPickupEntries,
  filterPickupEntries,
  normalizePickupFilter,
  normalizePickupGenre,
  createPickupRecord,
  pickupLogDetails
} from "../lib/pickup.js";
import { selectQuestionStatus } from "../../scripts/operator/question-list-model.js";
import { formatRelative } from "../../scripts/operator/utils.js";
import { GENRE_ALL_VALUE } from "../../scripts/operator/constants.js";

/** 閉じたときにフォーカスを戻す要素（追加・編集・削除の確認） */
const lastFocused = { add: null, edit: null, confirm: null };
/** 編集・削除している Pick Up */
let editingUid = "";
let deleting = null;

/** すべての Pick Up（新しく更新した順） */
export const pickupEntries = computed(() => buildPickupEntries(questionSources.questions.pickup));
const visibleEntries = computed(() => filterPickupEntries(pickupEntries.value, pickupState.filter));
const selectedEntry = computed(() => pickupEntries.value.find((entry) => entry.uid === pickupState.selectedId) || null);

/** 一覧・下の操作のバー・読み込み中の表示に出すもの */
export const pickupView = computed(() => {
  const selected = selectedEntry.value;
  const loaded = questionSources.pickupLoaded;
  return {
    ready: loaded,
    items: pickupItems(visibleEntries.value, formatRelative),
    selectedId: selected ? selected.uid : "",
    selectedLabel: pickupSelectedLabel(selected, Boolean(selected) && visibleEntries.value.some((entry) => entry.uid === selected.uid)),
    loader: {
      visible: operatorSession.isAuthorized && !loaded && !pickupState.alert,
      step: loaded ? PICKUP_LOADER_STEPS.length - 1 : operatorSession.isAuthorized ? 1 : 0
    }
  };
});

/** ダイアログの入力欄などに、描かれたあとで移ります（要素は Vue が描く）。 */
function focusById(id) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

function rememberFocus(key) {
  lastFocused[key] = document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

function restoreFocus(key) {
  const element = lastFocused[key];
  lastFocused[key] = null;
  if (element?.isConnected) element.focus();
}

/** 扱っている日程（Pick Up の状態を置く場所）。決まっていなければ null */
function statusChannel() {
  const eventId = String(operatorState.activeEventId || "").trim();
  const scheduleId = String(activeChannel.value?.scheduleId || "").trim();
  return eventId && scheduleId ? { eventId, scheduleId } : null;
}

/** 質問一覧の購読で、Pick Up を読めなかったとき */
export function handlePickupLoadError(error) {
  console.error("Pick Up Question を読めませんでした", error);
  pickupState.alert = "Pick Up Question の取得に失敗しました。";
}

/** ログアウトしたとき：選択・絞り込み・知らせ・ダイアログを初めに戻す */
export function resetPickup() {
  editingUid = "";
  deleting = null;
  Object.assign(pickupState, { selectedId: "", filter: GENRE_ALL_VALUE, alert: "" });
  pickupState.add.open = false;
  pickupState.edit.open = false;
  pickupState.confirm.open = false;
}

/** 「再読み込み」：questions/pickup を読み直す（ふだんは購読で新しくなる） */
export async function refreshPickupQuestions() {
  try {
    const pickup = await readPickupQuestions();
    questionSources.questions = { ...questionSources.questions, pickup };
    questionSources.pickupLoaded = true;
    pickupState.alert = "";
    showToast("最新の質問を読み込みました。", "success");
  } catch (error) {
    console.error("Pick Up Question を読み直せませんでした", error);
    showToast("Pick Up Question の再読み込みに失敗しました。", "error");
  }
}

/** ジャンルで絞り込みます（タブを押す・←→で移る）。 */
function setFilter(value) {
  const next = normalizePickupFilter(value || GENRE_ALL_VALUE);
  pickupState.filter = PICKUP_FILTER_TABS.some((tab) => tab.value === next) ? next : GENRE_ALL_VALUE;
}

/** uid の Pick Up（無ければ選んでいるもの）。無ければ知らせて null */
function targetEntry(uid, verb) {
  const id = typeof uid === "string" && uid ? uid : pickupState.selectedId;
  const entry = pickupEntries.value.find((item) => item.uid === id) || null;
  if (!entry) showToast(`${verb}する質問を選択してください。`, "error");
  return entry;
}

// --- 追加 -----------------------------------------------------------------------

/** 「質問を追加」：打ちかけの質問とジャンルは、閉じても残す */
export function openPickupAddDialog() {
  rememberFocus("add");
  pickupState.add.open = true;
  pickupState.add.submitting = false;
  focusById("op-pickup-question");
}

function closeAdd() {
  if (!pickupState.add.open) return;
  pickupState.add.open = false;
  pickupState.add.submitting = false;
  restoreFocus("add");
}

async function submitAdd() {
  pickupState.alert = "";
  const question = pickupState.add.question.trim();
  if (!question) {
    pickupState.alert = "質問内容を入力してください。";
    focusById("op-pickup-question");
    return;
  }
  const genre = normalizePickupGenre(pickupState.add.genre);
  pickupState.add.submitting = true;
  try {
    const now = Date.now();
    const uid = crypto.randomUUID();
    const channel = statusChannel();
    await savePickupQuestion(uid, createPickupRecord(uid, question, genre, null, now), channel && { ...channel, hasStatus: false, now });
    gasApi.logAction("PICKUP_ADD", pickupLogDetails(uid, question, genre));
    pickupState.add.question = "";
    pickupState.selectedId = uid;
    showToast("Pick Up Question を追加しました。", "success");
    closeAdd();
  } catch (error) {
    console.error("Pick Up Question を追加できませんでした", error);
    showToast("Pick Up Question の追加に失敗しました。", "error");
    pickupState.alert = "Pick Up Question の追加に失敗しました。もう一度お試しください。";
  } finally {
    pickupState.add.submitting = false;
  }
}

// --- 編集 -----------------------------------------------------------------------

function openEdit(uid) {
  const entry = targetEntry(uid, "編集");
  if (!entry) return;
  rememberFocus("edit");
  editingUid = entry.uid;
  pickupState.edit = { open: true, question: entry.question, genre: entry.genre, submitting: false };
  focusById("op-pickup-edit-question");
}

function closeEdit() {
  if (!pickupState.edit.open) return;
  pickupState.edit.open = false;
  pickupState.edit.submitting = false;
  editingUid = "";
  restoreFocus("edit");
}

async function submitEdit() {
  const uid = editingUid;
  if (!uid) {
    closeEdit();
    return;
  }
  const question = pickupState.edit.question.trim();
  if (!question) {
    pickupState.alert = "質問内容を入力してください。";
    focusById("op-pickup-edit-question");
    return;
  }
  const genre = normalizePickupGenre(pickupState.edit.genre);
  pickupState.edit.submitting = true;
  try {
    const now = Date.now();
    const existing = pickupEntries.value.find((entry) => entry.uid === uid);
    const channel = statusChannel();
    const hasStatus = Boolean(channel && selectQuestionStatus(operatorState.questionStatusEvent, { UID: uid, ピックアップ: true }, channel));
    await savePickupQuestion(uid, createPickupRecord(uid, question, genre, existing?.raw || null, now), channel && { ...channel, hasStatus, now });
    gasApi.logAction("PICKUP_UPDATE", pickupLogDetails(uid, question, genre));
    showToast("Pick Up Question を更新しました。", "success");
    closeEdit();
  } catch (error) {
    console.error("Pick Up Question を更新できませんでした", error);
    showToast("Pick Up Question の更新に失敗しました。", "error");
    pickupState.edit.submitting = false;
  }
}

// --- 削除 -----------------------------------------------------------------------

function openConfirm(uid) {
  const entry = targetEntry(uid, "削除");
  if (!entry) return;
  rememberFocus("confirm");
  deleting = entry;
  pickupState.confirm = { open: true, message: pickupDeleteMessage(entry.question), submitting: false };
  focusById("op-pickup-confirm-accept-button");
}

function closeConfirm() {
  if (!pickupState.confirm.open) return;
  pickupState.confirm.open = false;
  pickupState.confirm.submitting = false;
  deleting = null;
  restoreFocus("confirm");
}

async function acceptDelete() {
  const entry = deleting;
  if (!entry) {
    closeConfirm();
    return;
  }
  pickupState.confirm.submitting = true;
  try {
    await deletePickupQuestion(entry.uid, String(operatorState.activeEventId || "").trim());
    gasApi.logAction("PICKUP_DELETE", pickupLogDetails(entry.uid, entry.question, entry.genre));
    showToast("Pick Up Question を削除しました。", "success");
    if (pickupState.selectedId === entry.uid) pickupState.selectedId = "";
    closeConfirm();
  } catch (error) {
    console.error("Pick Up Question を削除できませんでした", error);
    showToast("Pick Up Question の削除に失敗しました。", "error");
    pickupState.confirm.submitting = false;
  }
}

/** 一覧と下の操作のバー（tool-lists-state.js の pickup）に渡す操作 */
export const pickupListActions = {
  select: (uid) => {
    pickupState.selectedId = pickupEntries.value.some((entry) => entry.uid === uid) ? uid : "";
  },
  edit: openEdit,
  remove: openConfirm
};

/** 絞り込みとダイアログ（pickup-state.js）に渡す操作 */
export const pickupActions = {
  setFilter,
  submitAdd: () => void submitAdd(),
  closeAdd,
  submitEdit: () => void submitEdit(),
  closeEdit,
  acceptDelete: () => void acceptDelete(),
  closeConfirm
};
