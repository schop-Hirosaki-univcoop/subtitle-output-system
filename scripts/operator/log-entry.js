// log-entry.js: 操作ログ1件を、表示と検索に使う形にします（DOM も Firebase も使わない）。
import { escapeHtml, getLogLevel, parseLogTimestamp } from "./utils.js";

// 日時の書式は作るのが重いので、1つを使い回す（toLocaleString("ja-JP") と同じ形）
const LOG_TIME_FORMAT = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric"
});

/**
 * ログ1件を、表示と検索に使う形にします（日時の文字列・行の HTML・検索用の文字列は、取得したときに1回だけ作る）。
 * @param {string} id
 * @param {object} entry
 */
export function normalizeLogEntry(id, entry) {
  const source = entry && typeof entry === "object" ? entry : {};
  const rawTs = source.Timestamp ?? source.timestamp ?? "";
  const date = typeof source.timestamp === "number" ? new Date(source.timestamp) : parseLogTimestamp(rawTs);
  const timestamp = date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
  const row = {
    id,
    Timestamp: source.Timestamp ?? source.timestamp ?? "",
    timestamp,
    User: String(source.User ?? source.user ?? ""),
    Action: String(source.Action ?? source.action ?? ""),
    Details: String(source.Details ?? source.details ?? ""),
    Level: source.Level ?? source.level ?? "",
    raw: source
  };
  const tsText = timestamp ? LOG_TIME_FORMAT.format(new Date(timestamp)) : String(rawTs || "");
  const level = getLogLevel(row);
  row.level = level;
  row.searchText = [tsText, row.User, row.Action, row.Details, level].join("\n").toLowerCase();
  row.html =
    `<div class="log-line lvl-${escapeHtml(level)}">` +
    `<span class="ts">[${escapeHtml(tsText)}]</span> ` +
    `<span class="badge level ${escapeHtml(level)}">${escapeHtml(level.toUpperCase())}</span> ` +
    `<span class="badge user">@${escapeHtml(row.User)}</span> ` +
    `<span class="badge action">${escapeHtml(row.Action.toUpperCase())}</span> ` +
    `<span class="details">${escapeHtml(row.Details)}</span>` +
    `</div>`;
  return row;
}
