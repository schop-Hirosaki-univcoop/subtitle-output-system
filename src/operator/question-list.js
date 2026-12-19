// question-list.js: テロップ操作パネルの質問の一覧です。
// 出す質問・絞り込み・選んでいる質問・ディスプレイに出ている質問は、テロップ操作の状態（operator-state.js）から computed で求め、
// 画面だけが持つもの（選んだ・チェックした・光らせる・反映を待つ）は question-list-state.js の questionListState に置く。
import { computed, markRaw, nextTick } from "vue";
import { operatorState } from "./operator-state.js";
import { questionListState, pendingLoadingUids, selectAllStateOf } from "./question-list-state.js";
import { nowShowing } from "./telop-view.js";
import { resolveNormalScheduleKey } from "./telop-context.js";
import { buildSelectedRowData, filterQuestionList, normalizeLiveReference, resolveDisplayScheduleKey } from "../lib/question-list-model.js";

/** 反映が届かなくても、待っている印を外すまでの時間 */
const LOADING_FALLBACK_MS = 5000;

/** 絞り込み（質問の種類・ジャンル・日程）。日程はディスプレイの日程を優先し、無ければ扱っている日程 */
export const listFilter = computed(() => ({
  subTab: operatorState.currentSubTab || "all",
  genre: typeof operatorState.currentGenre === "string" ? operatorState.currentGenre.trim() : "",
  scheduleKey: resolveDisplayScheduleKey(operatorState.displaySession) || resolveNormalScheduleKey()
}));

/** 絞り込んだあとの質問 */
export const visibleQuestions = computed(() => filterQuestionList(operatorState.allQuestions, listFilter.value));
const visibleUids = computed(() => new Set(visibleQuestions.value.map((q) => String(q.UID))));

/** 選んでいる質問（絞り込みで見えなければ null） */
export const selectedQuestion = computed(
  () => visibleQuestions.value.find((q) => String(q.UID) === questionListState.selectedUid) || null
);
/** 選んでいる質問の、操作に使う形（uid・名前・質問・回答済みか・Pick Up か。無ければ null） */
export const selectedRow = computed(() => (selectedQuestion.value ? buildSelectedRowData(selectedQuestion.value) : null));

/** チェックした質問のうち、見えているもの */
export const checkedVisibleUids = computed(() => [...questionListState.checkedUids].filter((uid) => visibleUids.value.has(uid)));
/** 全選択のチェックの形 */
export const selectAllState = computed(() => selectAllStateOf(visibleQuestions.value.length, checkedVisibleUids.value.length));

/** ディスプレイに出ている質問 */
export const liveReference = computed(() => normalizeLiveReference(nowShowing.value));
/** 反映を待っている印を出す質問 */
export const loadingUids = computed(() => pendingLoadingUids(questionListState.loading, operatorState.allQuestions));

// --- 操作 -------------------------------------------------------------------------

/** カードを押したとき。選んでいるカードをもう一度押すと選択を外す */
export function selectQuestion(uid) {
  if (!visibleUids.value.has(uid)) return;
  questionListState.selectedUid = questionListState.selectedUid === uid ? "" : uid;
}

export function clearQuestionSelection() {
  questionListState.selectedUid = "";
}

/** チェックを付け外しします（Set は入れ替えて Vue に伝える） */
export function setChecked(uid, checked) {
  const next = new Set(questionListState.checkedUids);
  if (checked) next.add(uid);
  else next.delete(uid);
  questionListState.checkedUids = markRaw(next);
}

/** 見えている質問すべてのチェックを付け外しします（全選択） */
export function setAllChecked(checked) {
  questionListState.checkedUids = markRaw(checked ? new Set(visibleUids.value) : new Set());
}

/** 送出した質問を1回だけ光らせる */
export function flashQuestion(uid) {
  questionListState.flashUid = uid;
  void nextTick(() => {
    if (questionListState.flashUid === uid) questionListState.flashUid = "";
  });
}

/**
 * 未回答に戻す操作の反映を待つ印を付けます（反映が届けば印は消え、届かなくても時間で外す）。
 * @param {object[]} questions
 * @returns {() => void} 印を外す（書き込みに失敗したとき）
 */
export function markLoading(questions) {
  const uids = questions.map((q) => String(q.UID));
  const next = new Map(questionListState.loading);
  questions.forEach((q) => next.set(String(q.UID), Boolean(q["回答済"])));
  questionListState.loading = markRaw(next);
  const clear = () => {
    const rest = new Map(questionListState.loading);
    uids.forEach((uid) => rest.delete(uid));
    questionListState.loading = markRaw(rest);
  };
  setTimeout(clear, LOADING_FALLBACK_MS);
  return clear;
}

/** ログアウトのとき：選択・チェック・印を空にする */
export function resetQuestionList() {
  Object.assign(questionListState, { selectedUid: "", checkedUids: markRaw(new Set()), flashUid: "", loading: markRaw(new Map()) });
}

/**
 * 一覧の外を押す・Esc で選択を外す見張りを始めます。
 * Esc は、ダイアログを閉じるのに使われたもの（events の画面のキー操作が先に受けて preventDefault する）は使わない。
 * @returns {() => void} 止める
 */
export function initQuestionList(doc = document) {
  const container = doc.getElementById("op-questions-cards");
  const handleClick = (event) => {
    const target = event.target;
    if (target instanceof Element && !target.closest(".q-card") && !target.closest(".row-checkbox") && !target.closest(".q-check")) {
      clearQuestionSelection();
    }
  };
  const handleKeydown = (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && questionListState.selectedUid) clearQuestionSelection();
  };
  container?.addEventListener("click", handleClick);
  doc.addEventListener("keydown", handleKeydown);
  return () => {
    container?.removeEventListener("click", handleClick);
    doc.removeEventListener("keydown", handleKeydown);
  };
}
