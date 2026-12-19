// presence-entries.js: オペレーターの在席（operatorPresence/{eventId}）を読み解き、自分の在席に書く中身を決める関数です。
// Vue にも DOM にも Firebase にも依存しない。読み書きは src/services/host-presence.js、つなぐのは src/composables/useHostPresence.js。
import { ensureString } from "../../scripts/shared/text.js";
import { normalizeScheduleId } from "../../scripts/shared/channel-paths.js";
import { derivePresenceScheduleKey, readPresenceEntry } from "../../scripts/shared/presence-keys.js";
import { formatScheduleRange } from "../../scripts/shared/schedule-range.js";

/** 日程を ID で探す。見つからなければ、ID を整えたもの同士で比べる */
export function findScheduleByIdOrAlias(schedules, scheduleId) {
  const id = ensureString(scheduleId);
  if (!id || !Array.isArray(schedules)) return null;
  const direct = schedules.find((schedule) => schedule.id === id);
  if (direct) return direct;
  const normalized = normalizeScheduleId(id);
  return normalized ? schedules.find((schedule) => normalizeScheduleId(schedule.id) === normalized) || null : null;
}

/** 在席の scheduleKey（`{eventId}::{scheduleId}::…`）から、一覧にある日程の ID を取り出す。無ければ "" */
export function extractScheduleIdFromKey(schedules, scheduleKey, eventId) {
  let working = ensureString(scheduleKey);
  const event = ensureString(eventId);
  if (!working) return "";
  if (event && working.startsWith(`${event}::`)) {
    working = working.slice(event.length + 2);
  }
  const [first] = working.split("::");
  if (!first || first === "label" || first === "session") return "";
  return findScheduleByIdOrAlias(schedules, first)?.id || "";
}

/** 在席が指している日程を、ID・scheduleKey・名前の順に探す */
export function resolveScheduleFromPresenceEntry(schedules, entry, eventId) {
  if (!entry || typeof entry !== "object") return { scheduleId: "", schedule: null };
  const direct = findScheduleByIdOrAlias(schedules, entry.scheduleId);
  if (direct) return { scheduleId: direct.id, schedule: direct };
  const derivedId = extractScheduleIdFromKey(schedules, entry.scheduleKey, eventId);
  const derived = findScheduleByIdOrAlias(schedules, derivedId);
  if (derived) return { scheduleId: derived.id, schedule: derived };
  const label = ensureString(entry.scheduleLabel);
  const byLabel = label ? (schedules || []).find((schedule) => ensureString(schedule.label) === label) : null;
  if (byLabel) return { scheduleId: byLabel.id, schedule: byLabel };
  return { scheduleId: ensureString(entry.scheduleId) || derivedId, schedule: null };
}

/**
 * 届いた在席を、画面で使う形の一覧にする（名前順）。日程の名前は、日程の一覧にあればそちら（新しい名前）にする。
 * @param {Record<string, object> | null} raw
 */
export function normalizeOperatorPresence(raw, eventId, schedules, selfUid) {
  if (!raw || typeof raw !== "object") return [];
  const uid = ensureString(selfUid);
  return Object.entries(raw)
    .filter(([entryId, payload]) => ensureString(entryId) && payload && typeof payload === "object")
    .map(([entryId, payload]) => {
      const entry = readPresenceEntry(eventId, ensureString(entryId), payload);
      const schedule = entry.scheduleId ? (schedules || []).find((item) => ensureString(item?.id) === entry.scheduleId) : null;
      return {
        ...entry,
        scheduleLabel: ensureString(schedule?.label) || entry.scheduleLabel,
        isSelf: Boolean(uid && entry.uid === uid)
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "ja"));
}

/**
 * 自分の在席のうち、いちばん新しいものが指す日程（「テロップ操作の日程へ移動」で使う）。無ければ null
 * @returns {{ entry: object, scheduleId: string, schedule: object | null } | null}
 */
export function findAssignedSchedule(entries, schedules, selfUid, eventId) {
  const uid = ensureString(selfUid);
  if (!uid) return null;
  const evaluated = (entries || [])
    .filter((entry) => ensureString(entry?.uid) === uid)
    .map((entry) => ({ entry, ...resolveScheduleFromPresenceEntry(schedules, entry, eventId), updatedAt: Number(entry.updatedAt || 0) || 0 }));
  const withSchedule = evaluated.filter((item) => item.scheduleId);
  const pool = withSchedule.length ? withSchedule : evaluated;
  if (!pool.length) return null;
  pool.sort((a, b) => b.updatedAt - a.updatedAt || ensureString(a.entry.entryId).localeCompare(ensureString(b.entry.entryId), "ja"));
  const { entry, scheduleId, schedule } = pool[0];
  return { entry, scheduleId, schedule };
}

/** 競合のダイアログに出す「誰がどの日程を開いているか」の一覧 */
export function buildConflictPresenceEntries(entries, schedules, eventId, selfUid) {
  const uid = ensureString(selfUid);
  const event = ensureString(eventId);
  return (entries || []).map((entry) => {
    const byId = entry.scheduleId ? findScheduleByIdOrAlias(schedules, entry.scheduleId) : null;
    const scheduleId = ensureString(byId?.id || entry.scheduleId || extractScheduleIdFromKey(schedules, entry.scheduleKey, event));
    const schedule = findScheduleByIdOrAlias(schedules, scheduleId) || byId;
    const scheduleLabel = schedule?.label || entry.scheduleLabel || scheduleId || "未選択";
    return {
      entryId: entry.entryId,
      uid: entry.uid,
      displayName: entry.displayName || entry.uid || entry.entryId,
      scheduleId,
      scheduleKey: ensureString(
        entry.scheduleKey ||
          (scheduleId ? derivePresenceScheduleKey(event, { scheduleId, scheduleLabel }, ensureString(entry.entryId)) : "")
      ),
      scheduleLabel,
      scheduleRange: schedule ? formatScheduleRange(schedule.startAt, schedule.endAt) : "",
      isSelf: Boolean(entry.isSelf || (uid && entry.uid === uid)),
      updatedAt: entry.updatedAt || 0
    };
  });
}

/**
 * 届いた在席のうち、自分（uid）が events の画面で書いたもの（新しい順）
 * @returns {Array<{ sessionId: string, updatedAt: number }>}
 */
export function collectOwnHostSessions(raw, uid) {
  const self = ensureString(uid);
  if (!self || !raw || typeof raw !== "object") return [];
  return Object.entries(raw)
    .filter(([, payload]) => payload && typeof payload === "object" && ensureString(payload.uid) === self)
    .filter(([, payload]) => !ensureString(payload.source) || ensureString(payload.source) === "events")
    .map(([entryId, payload]) => ({
      sessionId: ensureString(payload.sessionId) || ensureString(entryId),
      updatedAt: Number(payload.clientTimestamp || payload.updatedAt || 0) || 0
    }))
    .filter((entry) => entry.sessionId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * 自分の在席に使う sessionId を決める。前に使っていたもの → この端末に覚えたもの → いちばん新しい自分の在席、の順に、
 * データベースにあるものを使い直す（同じ人の在席を1つにまとめる）。どれも無ければ、覚えたもの・前のもの・新しく作るもの。
 */
export function chooseHostSessionId({ previous = "", stored = "", ownSessions = [], create }) {
  const existing = new Set(ownSessions.map((entry) => entry.sessionId));
  if (previous && existing.has(previous)) return previous;
  if (stored && existing.has(stored)) return stored;
  if (ownSessions[0]?.sessionId) return ownSessions[0].sessionId;
  return stored || previous || create();
}

/**
 * 自分の在席に書く中身（sessionId・時刻・reason を除く）。書かないとき（ログインしていない・イベントを確定していない）は null。
 * 日程は、日程を確定していれば選んでいる日程（無ければ確定した日程）、確定へ進む途中なら選んでいる日程、それ以外は確定した日程。
 */
export function buildHostPresence({
  user,
  event,
  eventCommitted,
  schedules,
  selectedScheduleId,
  committedScheduleId,
  committedScheduleLabel,
  scheduleCommitted,
  pendingTarget,
  sessionId
}) {
  const uid = ensureString(user?.uid);
  const eventId = ensureString(event?.id);
  if (!uid || !eventId || !eventCommitted) return null;
  const selected = ensureString(selectedScheduleId);
  const committed = ensureString(committedScheduleId);
  let scheduleId = "";
  if (scheduleCommitted) {
    scheduleId = selected || committed;
  } else if (pendingTarget && selected) {
    scheduleId = selected;
  }
  if (!scheduleId) scheduleId = committed;
  const find = (id) => findScheduleByIdOrAlias(schedules, id);
  const selectedSchedule = selected ? find(selected) : null;
  const selectedScheduleLabel = selectedSchedule ? ensureString(selectedSchedule.label) || selected : selected;
  let scheduleLabel = "";
  if (scheduleId) {
    scheduleLabel =
      (scheduleId === committed && ensureString(committedScheduleLabel)) || ensureString(find(scheduleId)?.label) || scheduleId;
  }
  return {
    uid,
    email: ensureString(user?.email),
    displayName: ensureString(user?.displayName),
    eventId,
    eventName: ensureString(event?.name || eventId),
    scheduleId,
    scheduleKey: scheduleId ? derivePresenceScheduleKey(eventId, { scheduleId, scheduleLabel }, ensureString(sessionId)) : "",
    scheduleLabel,
    selectedScheduleId: selected,
    selectedScheduleLabel,
    source: "events"
  };
}
