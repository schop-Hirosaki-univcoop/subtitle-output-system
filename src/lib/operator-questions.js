// operator-questions.js: テロップ操作の質問の一覧を、届いたデータ（質問・リンク・質問の状態・イベントと日程）から作る関数です。
// Vue にも DOM にも Firebase にも依存しない。
import { normalizeScheduleId, buildScheduleKey } from "../../scripts/shared/channel-paths.js";
import { resolveGenreLabel } from "../../scripts/operator/utils.js";
import { selectQuestionStatus } from "../../scripts/operator/question-list-model.js";

/** イベントの一覧（questionIntake/events）を、ID からイベントを引ける Map にする */
export function buildEventsById(eventsBranch) {
  const map = new Map();
  Object.entries(eventsBranch && typeof eventsBranch === "object" ? eventsBranch : {}).forEach(([eventId, value]) => {
    const id = String(eventId);
    map.set(id, { id, name: String(value?.name || "").trim(), raw: value });
  });
  return map;
}

/** 日程（questionIntake/schedules）を、scheduleKey（`{eventId}::{scheduleId}`）から日程を引ける Map にする */
export function buildScheduleMetadata(schedulesBranch, eventsById = new Map()) {
  const map = new Map();
  Object.entries(schedulesBranch && typeof schedulesBranch === "object" ? schedulesBranch : {}).forEach(([eventId, branch]) => {
    if (!branch || typeof branch !== "object") return;
    const eventKey = String(eventId);
    const eventName = String(eventsById.get(eventKey)?.name || "").trim();
    Object.entries(branch).forEach(([scheduleId, value]) => {
      const key = buildScheduleKey(eventKey, scheduleId);
      const label = String(value?.label || "").trim();
      const date = String(value?.date || "").trim();
      map.set(key, {
        key,
        eventId: eventKey,
        scheduleId: String(scheduleId),
        eventName,
        label: label || date || String(scheduleId),
        date,
        startAt: String(value?.startAt || "").trim(),
        endAt: String(value?.endAt || "").trim(),
        raw: value
      });
    });
  });
  return map;
}

/** 質問フォームのリンク（token → eventId・scheduleId）を、scheduleKey つきの Map にする */
export function buildTokensMap(tokens) {
  const map = new Map();
  (tokens instanceof Map ? tokens : new Map()).forEach(({ eventId, scheduleId }, token) => {
    if (!eventId || !scheduleId) return;
    const normalized = normalizeScheduleId(scheduleId);
    map.set(token, { eventId, scheduleId: normalized, scheduleKey: buildScheduleKey(eventId, normalized) });
  });
  return map;
}

/**
 * 届いた質問（通常と Pick Up）を、uid から引ける Map にする。Pick Up には印を付ける
 * @param {{ normal?: Record<string, object>, pickup?: Record<string, object> }} branch
 */
export function buildQuestionsByUid({ normal = {}, pickup = {} } = {}) {
  const map = new Map();
  const merge = (uidKey, record, type) => {
    if (!record || typeof record !== "object") return;
    const uid = String(record.uid ?? uidKey ?? "").trim();
    if (!uid) return;
    const next = { ...record, uid, type };
    if (type === "pickup") next.pickup = true;
    map.set(uid, next);
  };
  Object.entries(normal && typeof normal === "object" ? normal : {}).forEach(([uid, record]) => merge(uid, record, "normal"));
  Object.entries(pickup && typeof pickup === "object" ? pickup : {}).forEach(([uid, record]) => merge(uid, record, "pickup"));
  return map;
}

/**
 * 質問1件を、一覧で使う形（日本語のキー）にする。日程は、質問の scheduleKey か、投稿したリンク（token）から決める。
 * @param {Record<string, any>} record
 * @param {{ scheduleMetadata: Map<string, object>, eventsById: Map<string, object>, tokensByToken: Map<string, object> }} maps
 */
export function normalizeQuestionRecord(record, { scheduleMetadata, eventsById, tokensByToken }) {
  const item = record && typeof record === "object" ? record : {};
  let scheduleKey = String(item.scheduleKey ?? "").trim();
  let eventId = "";
  let rawScheduleId = "";
  if (!scheduleKey) {
    const tokenInfo = tokensByToken?.get(String(item.token ?? "").trim());
    if (tokenInfo) {
      scheduleKey = tokenInfo.scheduleKey || "";
      eventId = tokenInfo.eventId || "";
      rawScheduleId = tokenInfo.scheduleId || "";
    }
  }
  const meta = scheduleKey ? scheduleMetadata?.get(scheduleKey) || null : null;
  if (meta) {
    eventId = String(meta.eventId || "").trim();
    rawScheduleId = String(meta.scheduleId || "").trim();
  }
  const normalizedScheduleId = eventId ? normalizeScheduleId(rawScheduleId) : rawScheduleId;
  const label = meta ? String(meta.label || "").trim() : "";
  const eventName = (meta ? String(meta.eventName || "").trim() : "") || (eventId ? String(eventsById?.get(eventId)?.name || "").trim() : "");
  const startAt = meta ? String(meta.startAt || "").trim() : "";
  const endAt = meta ? String(meta.endAt || "").trim() : "";
  return {
    UID: item.uid,
    班番号: "",
    ラジオネーム: item.name,
    "質問・お悩み": item.question,
    ジャンル: resolveGenreLabel(item.genre),
    イベントID: eventId,
    イベント名: eventName,
    日程ID: rawScheduleId || (eventId ? normalizedScheduleId : ""),
    日程: scheduleKey || label,
    日程表示: label,
    開始日時: startAt,
    終了日時: endAt,
    参加者ID: "",
    回答済: !!item.answered,
    選択中: !!item.selecting,
    ピックアップ: !!item.pickup,
    __ts: Number(item.ts || 0),
    __scheduleKey: scheduleKey || "",
    __scheduleLabel: label,
    __scheduleStart: startAt,
    __scheduleEnd: endAt
  };
}

/**
 * 質問の一覧を作る。回答済・選択中は、質問の状態（questionStatus/{eventId}）の、その質問の日程の場所から読む。
 * @param {Map<string, object>} questionsByUid
 * @param {{ eventId: string, branch: object } | null} statusEvent
 * @param {{ eventId: string, scheduleId: string }} channel 扱っているイベント・日程（Pick Up の状態を置く場所）
 * @param {Parameters<typeof normalizeQuestionRecord>[1]} maps
 */
export function buildQuestionList(questionsByUid, statusEvent, channel, maps) {
  const list = [];
  questionsByUid.forEach((record, uid) => {
    const base = normalizeQuestionRecord({ ...record, uid }, maps);
    const status = selectQuestionStatus(statusEvent, base, channel);
    list.push(status ? { ...base, 回答済: status.answered, 選択中: status.selecting } : base);
  });
  return list;
}
