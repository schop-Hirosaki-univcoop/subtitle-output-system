// question-list-state.js: テロップ操作パネルの質問の一覧（QuestionList.vue）の、画面だけが持つ状態と、形を作る関数です。
// 一覧に出す質問・絞り込み・選んでいる質問などは、テロップ操作の状態から question-list.js が computed で求める。
import { reactive, markRaw, inject } from "vue";
import { formatOperatorName, resolveGenreLabel } from "../lib/operator-format.js";
import { isPickUpQuestion, isViewingAllGenres } from "../lib/question-list-model.js";

export const QUESTION_LIST_KEY = Symbol("question-list-actions");

export const questionListState = reactive({
  /** 選んでいる質問の UID（絞り込みで見えなくなったら、選んでいないことになる） */
  selectedUid: "",
  /** チェックした質問の UID（見えている質問のチェックだけが効く） */
  checkedUids: markRaw(new Set()),
  /** 送出した直後に1回だけ光らせる質問の UID */
  flashUid: "",
  /** 未回答に戻す操作の反映を待っている質問（UID → 戻す前に回答済みだったか） */
  loading: markRaw(new Map())
});

/**
 * カードに渡す値（文字列と真偽だけ。同じ値ならカードは描き直さない）。
 * ジャンルは「すべて」を見ているときだけ出す。
 */
export function buildQuestionCards(questions, genreFilter = "") {
  const showGenre = isViewingAllGenres(genreFilter);
  return (Array.isArray(questions) ? questions : []).map((question) => ({
    question,
    uid: String(question.UID),
    name: formatOperatorName(question["ラジオネーム"]) || "—",
    genre: showGenre ? resolveGenreLabel(String(question["ジャンル"] ?? "").trim() || "その他") : "",
    text: String(question["質問・お悩み"] ?? "").trim(),
    group: String(question["班番号"] ?? "").trim(),
    answered: Boolean(question["回答済"]),
    selecting: Boolean(question["選択中"]),
    pickup: isPickUpQuestion(question)
  }));
}

/**
 * 反映を待っている質問のうち、まだ反映されていないもの（未回答に戻したのに、まだ回答済みのもの）。
 * @param {Map<string, boolean>} loading UID → 戻す前に回答済みだったか
 * @param {object[]} questions
 * @returns {Set<string>}
 */
export function pendingLoadingUids(loading, questions) {
  const byUid = new Map((Array.isArray(questions) ? questions : []).map((q) => [String(q.UID), q]));
  return new Set([...loading].filter(([uid, wasAnswered]) => !(wasAnswered && byUid.has(uid) && !byUid.get(uid)["回答済"])).map(([uid]) => uid));
}

/** 全選択のチェックの形（すべて・一部） */
export function selectAllStateOf(visibleCount, checkedCount) {
  return { checked: visibleCount > 0 && checkedCount === visibleCount, indeterminate: checkedCount > 0 && checkedCount < visibleCount };
}

/** @returns {{ select: (uid: string) => void, check: (uid: string, checked: boolean) => void }} */
export function useQuestionListActions() {
  return inject(QUESTION_LIST_KEY);
}
