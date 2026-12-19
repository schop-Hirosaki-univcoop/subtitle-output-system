// operator-format.js: オペレーター画面の補助関数（エスケープ・ルビ・相対時刻・名前・ジャンル・ログ）です。
import { GENRE_OPTIONS } from "./operator-constants.js";
import { renderRubyHtml as renderSharedRubyHtml } from "../../scripts/shared/ruby-dictionary.js";

/**
 * HTML特殊文字をエスケープしてXSSを防止します。
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  const s = value == null ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * 辞書エントリを参照してrubyタグ付きHTML文字列を生成します（空白はまとめて1つにする）。
 * ルビの付け方はディスプレイと同じ scripts/shared/ruby-dictionary.js を使います。
 * @param {unknown} text
 * @param {Array<{ term?: string, ruby?: string }>} [dictionaryEntries]
 * @returns {string}
 */
export function renderRubyHtml(text, dictionaryEntries = []) {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "";
  }
  const entries = Array.isArray(dictionaryEntries)
    ? dictionaryEntries
        .map((entry) => ({ term: String(entry?.term ?? "").trim(), ruby: String(entry?.ruby ?? "").trim() }))
        .filter((entry) => entry.term && entry.ruby)
    : [];
  return renderSharedRubyHtml(normalized, entries);
}

/**
 * 更新日時フィールドをミリ秒に正規化します。
 * Firestore TimestampやRTDBの数値を考慮します。
 * @param {unknown} value
 * @returns {number}
 */
export function normalizeUpdatedAt(value) {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (value.seconds) return value.seconds * 1000;
  return 0;
}

/**
 * 現在時刻からの相対時間を日本語表記で返します。
 * @param {number} ms - Unixミリ秒
 * @returns {string}
 */
export function formatRelative(ms) {
  if (!ms) return "—";
  const diff = Math.max(0, Date.now() - ms);
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}秒前`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前`;
  const days = Math.floor(hours / 24);
  return `${days}日前`;
}

/**
 * オペレーター名をトリムし、未設定時は空文字を返します。
 * @param {unknown} name
 * @returns {string}
 */
export function formatOperatorName(name) {
  return String(name ?? "").trim();
}

/**
 * ジャンル検索用のキーを正規化します。
 * NFKC正規化・ゼロ幅スペース除去・小文字化を実施します。
 * @param {unknown} key
 * @returns {string}
 */
export function normKey(key) {
  return String(key || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

const GENRE_LOOKUP = new Map(GENRE_OPTIONS.map((label) => [normKey(label), label]));

/**
 * ジャンル選択値を既知の候補ラベルに変換します。
 * 未知の値はそのまま返し、空の場合は「その他」を返します。
 * @param {unknown} value
 * @returns {string}
 */
export function resolveGenreLabel(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "その他";
  const mapped = GENRE_LOOKUP.get(normKey(raw));
  return mapped || raw;
}

/**
 * 各種タイムスタンプ形式をDateに変換します。
 * Excel系列値やUnix秒/ミリ秒を考慮します。
 * @param {unknown} ts
 * @returns {Date|null}
 */
export function parseLogTimestamp(ts) {
  if (ts == null) return null;
  if (ts instanceof Date && !isNaN(ts)) return ts;
  if (typeof ts === "number") {
    if (ts > 1e12) return new Date(ts);
    if (ts > 1e10) return new Date(ts * 1000);
    const ms = (ts - 25569) * 86400 * 1000;
    return new Date(ms);
  }
  if (typeof ts === "string") {
    let s = ts.trim();
    if (!s) return null;
    if (/^\d{4}\/\d{1,2}\/\d{1,2}/.test(s)) {
      const [dPart, tPart = "00:00:00"] = s.split(" ");
      const [y, m, d] = dPart.split("/").map(Number);
      const [hh = 0, mm = 0, ss = 0] = tPart.split(":").map(Number);
      return new Date(y, m - 1, d, hh, mm, ss);
    }
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) {
      s = s.replace(" ", "T");
    }
    const date = new Date(s);
    if (!isNaN(date)) return date;
  }
  return null;
}

export function getLogLevel(log) {
  const action = String(log.Action || "").toLowerCase();
  const details = String(log.Details || "").toLowerCase();
  if (/(error|failed|exception|timeout|unauthorized|forbidden|denied)/.test(action + details)) return "error";
  if (/\b5\d{2}\b|\b4\d{2}\b/.test(details)) return "error";
  if (/(delete|clear|remove|reset|unanswer)/.test(action)) return "warn";
  if (/(display|send|answer|set_answered|batch_set_answered|edit|add|toggle|update)/.test(action)) return "success";
  if (/(fetch|read|log|whoami)/.test(action)) return "info";
  return "info";
}

