// question-list-model.js: 質問一覧（Vue の QuestionList）の表示に使う純粋関数をまとめます。
// Firebase や DOM に依存しないため、Node のテストから直接読み込めます。
import { GENRE_ALL_VALUE } from "./constants.js";
import { normalizeScheduleId } from "../shared/channel-paths.js";

const PICK_UP_NAME_CANONICAL = "pick up question";

/**
 * Pick Up Question（運営が用意した質問）かどうかを判定します。
 * @param {Record<string, unknown>} record
 * @returns {boolean}
 */
export function isPickUpQuestion(record) {
  if (!record || typeof record !== "object") {
    return false;
  }
  if (record["ピックアップ"] === true) {
    return true;
  }
  const radioName = String(record["ラジオネーム"] ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return radioName === PICK_UP_NAME_CANONICAL;
}

/**
 * ジャンルの選択が「すべて」かどうかを判定します。
 * @param {unknown} genre
 * @returns {boolean}
 */
export function isViewingAllGenres(genre) {
  const value = typeof genre === "string" ? genre.trim() : "";
  return !value || value.toLowerCase() === GENRE_ALL_VALUE;
}

/**
 * 質問レコードから、操作パネルが参照する選択中の質問の情報を作ります。
 * @param {Record<string, unknown>} question
 * @returns {{ uid: string, name: unknown, question: unknown, isAnswered: boolean, participantId: string, genre: string, isPickup: boolean }}
 */
export function buildSelectedRowData(question) {
  return {
    uid: String(question.UID),
    name: question["ラジオネーム"],
    question: question["質問・お悩み"],
    isAnswered: !!question["回答済"],
    participantId: String(question["参加者ID"] ?? "").trim(),
    genre: String(question["ジャンル"] ?? "").trim() || "その他",
    isPickup: isPickUpQuestion(question)
  };
}

/**
 * テロップ操作パネルで表示中の日程キー（eventId::scheduleId）を求めます。
 * @param {Record<string, any> | null | undefined} displaySession
 * @returns {string}
 */
export function resolveDisplayScheduleKey(displaySession) {
  const session = displaySession && typeof displaySession === "object" ? displaySession : {};
  const assignment = session.assignment && typeof session.assignment === "object" ? session.assignment : null;
  const eventId = String(session.eventId || assignment?.eventId || "").trim();
  const scheduleId = normalizeScheduleId(session.scheduleId || assignment?.scheduleId || "");
  const derivedKey = eventId && scheduleId ? `${eventId}::${scheduleId}` : "";
  return String(assignment?.scheduleKey || derivedKey || "").trim();
}

/**
 * タブ・ジャンル・日程で質問を絞り込み、新しい順に並べます。
 * Pick Up Question には日程の絞り込みを適用しません。
 * @param {Array<Record<string, unknown>>} questions
 * @param {{ subTab?: string, genre?: string, scheduleKey?: string }} filters
 * @returns {Array<Record<string, unknown>>}
 */
export function filterQuestionList(questions, { subTab = "all", genre = "", scheduleKey = "" } = {}) {
  const list = Array.isArray(questions) ? questions : [];
  const viewingPuqTab = subTab === "puq";
  const viewingNormalTab = subTab === "normal";
  const allGenres = isViewingAllGenres(genre);
  const selectedGenre = typeof genre === "string" ? genre.trim() : "";
  return list
    .filter((item) => {
      const isPuq = isPickUpQuestion(item);
      if (viewingPuqTab && !isPuq) return false;
      if (viewingNormalTab && isPuq) return false;
      const itemGenre = String(item["ジャンル"] ?? "").trim() || "その他";
      if (!allGenres && itemGenre !== selectedGenre) return false;
      const itemSchedule = String(item.__scheduleKey ?? item["日程"] ?? "").trim();
      if (!isPuq && scheduleKey && itemSchedule !== scheduleKey) return false;
      return true;
    })
    .sort((a, b) => Number(b.__ts || 0) - Number(a.__ts || 0));
}

/**
 * 表示中のテロップ（nowShowing）から、照合に使う値を取り出します。
 * @param {Record<string, unknown> | null | undefined} live
 * @returns {{ uid: string, participantId: string, question: string, name: string }}
 */
export function normalizeLiveReference(live) {
  return {
    uid: live && typeof live.uid !== "undefined" ? String(live.uid || "") : "",
    participantId: String(live?.participantId || "").trim(),
    question: String(live?.question ?? ""),
    name: String(live?.name ?? "")
  };
}

/**
 * 質問が表示中のテロップと一致するかを判定します。
 * uid があれば uid で照合し、無い場合は参加者ID＋質問文、またはラジオネーム＋質問文で照合します。
 * @param {Record<string, unknown>} question
 * @param {{ uid: string, participantId: string, question: string, name: string }} liveRef
 * @returns {boolean}
 */
export function isLiveQuestion(question, liveRef) {
  if (!liveRef) return false;
  const uid = String(question.UID || "");
  if (liveRef.uid && liveRef.uid.trim()) {
    return liveRef.uid === uid;
  }
  const questionText = String(question["質問・お悩み"] ?? "").trim();
  const participantId = String(question["参加者ID"] ?? "").trim();
  const radioName = String(question["ラジオネーム"] ?? "").trim();
  if (liveRef.participantId && participantId && liveRef.question) {
    if (liveRef.participantId === participantId && liveRef.question === questionText) {
      return true;
    }
  }
  if (liveRef.name && radioName && liveRef.question) {
    if (liveRef.name === radioName && liveRef.question === questionText) {
      return true;
    }
  }
  return false;
}
