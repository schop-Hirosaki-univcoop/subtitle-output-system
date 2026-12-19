// question-list-model.js: 質問一覧（Vue の QuestionList）の表示に使う純粋関数をまとめます。
// Firebase や DOM に依存しないため、Node のテストから直接読み込めます。
import { GENRE_ALL_VALUE } from "./operator-constants.js";
import { normalizeScheduleId, getQuestionStatusPath, buildScheduleKey } from "../../scripts/shared/channel-paths.js";
import { ensureString } from "../../scripts/shared/text.js";

/**
 * Pick Up Question（運営が用意した質問）かどうかを判定します。
 * Pick Up Question は questions/pickup に置かれ、読み込み時に「ピックアップ」が true になります。
 * 質問の状態の置き場所もこの値で決まるため、ラジオネームなどの見た目では判定しません
 * （参加者が「Pick Up Question」というラジオネームで投稿しても、通常の質問として扱う）。
 * @param {Record<string, unknown>} record
 * @returns {boolean}
 */
export function isPickUpQuestion(record) {
  return Boolean(record && typeof record === "object" && record["ピックアップ"] === true);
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
  const derivedKey = eventId && scheduleId ? buildScheduleKey(eventId, scheduleId) : "";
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


/**
 * 質問の状態（questionStatus）を置くイベントと日程を返します。
 * - Pick Up Question は全日程で共有する質問なので、送出しているチャンネルの日程に置きます。
 * - 通常の質問は、その質問の日程に置きます（分からなければチャンネルの日程）。
 * @param {Record<string, unknown>} question 一覧の質問（UID・イベントID・日程ID・ピックアップ）
 * @param {{ eventId: string, scheduleId: string }} channel 送出しているチャンネル
 * @returns {{ eventId: string, scheduleId: string }}
 */
export function resolveQuestionStatusLocation(question, channel) {
  const channelEventId = ensureString(channel?.eventId);
  const channelScheduleId = ensureString(channel?.scheduleId);
  if (isPickUpQuestion(question)) {
    return { eventId: channelEventId, scheduleId: channelScheduleId };
  }
  return {
    eventId: ensureString(question?.["イベントID"]) || channelEventId,
    scheduleId: ensureString(question?.["日程ID"]) || channelScheduleId
  };
}

/**
 * 質問がこのチャンネルのイベントのものかどうか（Pick Up Question はどのイベントでも使うので true）。
 * @param {Record<string, unknown>} question
 * @param {{ eventId: string }} channel
 * @returns {boolean}
 */
export function belongsToChannelEvent(question, channel) {
  return isPickUpQuestion(question) || ensureString(question?.["イベントID"]) === ensureString(channel?.eventId);
}

/**
 * 表示中（nowShowing）が指している質問を一覧から探します。
 * uid を持たない古いデータは、ラジオネームと質問文で探します。
 * @param {Array<Record<string, unknown>>} questions
 * @param {{ uid?: string, name?: string, question?: string } | null} nowShowing
 * @returns {Record<string, unknown> | null}
 */
export function findQuestionForNowShowing(questions, nowShowing) {
  if (!nowShowing || typeof nowShowing !== "object" || !Array.isArray(questions)) {
    return null;
  }
  const uid = ensureString(nowShowing.uid);
  if (uid) {
    return questions.find((item) => ensureString(item?.UID) === uid) || null;
  }
  if (nowShowing.name && nowShowing.question) {
    return (
      questions.find(
        (item) => item?.["ラジオネーム"] === nowShowing.name && item?.["質問・お悩み"] === nowShowing.question
      ) || null
    );
  }
  return null;
}

/**
 * 質問の状態の更新を、RTDB のルートからのパス（multi-path update の形）で updates に書き足します。
 * 同じ質問に後から書き足した値が優先されます。
 * @param {Record<string, unknown>} updates
 * @param {Record<string, unknown>} question UID を持つ質問
 * @param {{ eventId: string, scheduleId: string }} channel
 * @param {Record<string, unknown>} fields 例: { selecting: false, answered: true, updatedAt }
 * @returns {Record<string, unknown>} updates（同じオブジェクト）
 */
export function addQuestionStatusUpdates(updates, question, channel, fields) {
  const uid = ensureString(question?.UID);
  if (!uid) {
    return updates;
  }
  const { eventId, scheduleId } = resolveQuestionStatusLocation(question, channel);
  const basePath = `${getQuestionStatusPath(eventId, isPickUpQuestion(question), scheduleId)}/${uid}`;
  Object.entries(fields).forEach(([field, value]) => {
    updates[`${basePath}/${field}`] = value;
  });
  return updates;
}

/**
 * 質問の状態を、書き込むときと同じ場所（resolveQuestionStatusLocation）から読み取ります。
 * - Pick Up Question はチャンネルの日程の状態だけを使います（ほかの日程で回答済みでも、この日程では未回答）。
 * - 通常の質問は、その質問の日程の状態を使います。
 * 状態が無ければ null（未回答・未選択として扱う）。
 * @param {{ eventId: string, branch: Record<string, unknown> } | null} eventStatus
 *   購読している questionStatus/{eventId} の中身と、そのイベントID
 * @param {Record<string, unknown>} question 一覧の質問（UID・イベントID・日程ID・ピックアップ）
 * @param {{ eventId: string, scheduleId: string }} channel 送出しているチャンネル
 * @returns {{ answered: boolean, selecting: boolean, updatedAt: number } | null}
 */
export function selectQuestionStatus(eventStatus, question, channel) {
  const uid = ensureString(question?.UID);
  const branch = eventStatus?.branch;
  if (!uid || !branch || typeof branch !== "object") {
    return null;
  }
  const { eventId, scheduleId } = resolveQuestionStatusLocation(question, channel);
  if (!eventId || eventId !== ensureString(eventStatus.eventId)) {
    return null;
  }
  const scheduleNode = branch[normalizeScheduleId(scheduleId)];
  const status = scheduleNode && typeof scheduleNode === "object" ? scheduleNode[uid] : null;
  if (!status || typeof status !== "object") {
    return null;
  }
  return {
    answered: status.answered === true,
    selecting: status.selecting === true,
    updatedAt: Number(status.updatedAt || 0)
  };
}
