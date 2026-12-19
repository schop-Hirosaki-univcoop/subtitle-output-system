// pickup.js: Pick Up Question の一覧・絞り込み・保存する形を決める関数です（Vue も DOM も Firebase も使わない）。
import { GENRE_ALL_VALUE } from "../../scripts/operator/constants.js";
import { resolveGenreLabel } from "../../scripts/operator/utils.js";

/** ジャンル（無い・知らないものは、そのまま。空なら「その他」） */
export function normalizePickupGenre(value) {
  return resolveGenreLabel(value) || "その他";
}

/** 絞り込みの値（空・"all" は「すべて」） */
export function normalizePickupFilter(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === GENRE_ALL_VALUE) return GENRE_ALL_VALUE;
  return normalizePickupGenre(raw);
}

/**
 * questions/pickup の中身を、一覧に使う形にします（質問の無いものは除き、新しく更新した順）。
 * @param {Record<string, any> | any[] | null | undefined} value
 * @returns {Array<{ uid: string, question: string, genre: string, updatedAt: number, raw: object }>}
 */
export function buildPickupEntries(value) {
  const pairs = Array.isArray(value)
    ? value.map((item) => [item?.uid, item])
    : Object.entries(value && typeof value === "object" ? value : {});
  const list = [];
  pairs.forEach(([key, record]) => {
    const entry = record && typeof record === "object" ? record : {};
    const uid = String(key || entry.uid || "").trim();
    const question = String(entry.question || "").trim();
    if (!uid || !question) return;
    list.push({
      uid,
      question,
      genre: resolveGenreLabel(entry.genre),
      updatedAt: Number(entry.updatedAt || entry.ts || 0) || 0,
      raw: { ...entry, uid }
    });
  });
  return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/** ジャンルで絞り込みます（「すべて」ならそのまま） */
export function filterPickupEntries(entries, filter) {
  const active = normalizePickupFilter(filter);
  const list = Array.isArray(entries) ? entries : [];
  return active === GENRE_ALL_VALUE ? list : list.filter((entry) => normalizePickupGenre(entry.genre) === active);
}

const RECORD_FIELDS = new Set(["uid", "name", "question", "genre", "pickup", "type", "ts", "updatedAt"]);

/**
 * questions/pickup/{uid} に書く形（決まった欄だけ。作ったときの ts は残す）。
 * @param {object | null} existing 今の中身（編集のとき）
 */
export function createPickupRecord(uid, question, genre, existing = null, timestamp = Date.now()) {
  const kept = {};
  Object.entries(existing && typeof existing === "object" ? existing : {}).forEach(([key, value]) => {
    if (RECORD_FIELDS.has(key)) kept[key] = value;
  });
  return {
    ...kept,
    uid,
    question,
    genre,
    pickup: true,
    type: "pickup",
    name: String(kept.name || "Pick Up Question"),
    ts: kept.ts || timestamp,
    updatedAt: timestamp
  };
}

/** 操作ログに書く文（質問は40字まで） */
export function pickupLogDetails(uid, question, genre) {
  const snippet = String(question || "").replace(/\s+/g, " ").trim();
  const truncated = snippet.length > 40 ? `${snippet.slice(0, 40)}…` : snippet || "—";
  return `UID: ${String(uid || "")}, Genre: ${normalizePickupGenre(genre)}, Q: ${truncated}`;
}

/**
 * 質問の状態（questionStatus/{eventId}）のうち、その Pick Up の状態がある日程。
 * 日程の下に置いた状態だけを見る（状態そのものが置かれた、古い形の欄は日程ではない）。
 */
export function pickupStatusScheduleIds(eventStatus, uid) {
  const isStatus = (value) => value && typeof value === "object" && (value.answered !== undefined || value.selecting !== undefined);
  return Object.entries(eventStatus && typeof eventStatus === "object" ? eventStatus : {})
    .filter(([, value]) => value && typeof value === "object" && !isStatus(value) && isStatus(value[uid]))
    .map(([scheduleId]) => scheduleId);
}
