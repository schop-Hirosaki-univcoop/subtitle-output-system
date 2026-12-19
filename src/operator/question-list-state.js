// question-list-state.js: テロップ操作パネルの質問の一覧（QuestionList.vue）の状態です。
// OperatorApp の state から中身を入れるのは question-list-controller.js、カードに渡す形を作るのは下の関数（Vue も DOM も使わない）。
import { reactive, markRaw, inject } from "vue";
import { formatOperatorName, resolveGenreLabel } from "../../scripts/operator/utils.js";
import {
  filterQuestionList,
  isPickUpQuestion,
  isViewingAllGenres,
  normalizeLiveReference
} from "../../scripts/operator/question-list-model.js";

export const QUESTION_LIST_KEY = Symbol("question-list-actions");

export const questionListState = reactive({
  /** 質問（数が多いので Vue に深く見張らせない。読み直すたびに配列ごと入れ替える） */
  questions: markRaw([]),
  /** 絞り込み（タブ・ジャンル・日程のキー） */
  filter: { subTab: "all", genre: "", scheduleKey: "" },
  /** 選んでいる質問の UID */
  selectedUid: "",
  /** ディスプレイに出ている質問 */
  live: normalizeLiveReference(null),
  /** 送出した直後に1回だけ光らせる質問の UID */
  flashUid: "",
  /** 未回答に戻す操作の反映を待っている質問の UID */
  loadingUids: markRaw(new Set())
});

/** 絞り込んだあとの質問 */
export function visibleQuestions(state = questionListState) {
  return filterQuestionList(state.questions, state.filter);
}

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

/** @returns {{ select: (uid: string) => void }} */
export function useQuestionListActions() {
  return inject(QUESTION_LIST_KEY);
}
