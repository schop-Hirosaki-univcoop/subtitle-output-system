import { test } from "node:test";
import assert from "node:assert/strict";

import { normalizeLogEntry } from "../scripts/operator/log-entry.js";

const ts = Date.UTC(2026, 11, 18, 16, 5, 6); // 日本時間 2026/12/19 1:05:06

test("日時は日本時間で、以前の toLocaleString と同じ形にする", () => {
  const row = normalizeLogEntry("a", { timestamp: ts, User: "op@example.com", Action: "send", Details: "質問を送出" });
  assert.equal(row.timestamp, ts);
  assert.equal(row.html.includes("[2026/12/19 1:05:06]"), true);
  assert.equal(row.html, row.html.trim());
  assert.equal(row.level, "success");
});

test("検索用の文字列に、日時・人・操作・詳細・レベルを小文字で入れる", () => {
  const row = normalizeLogEntry("a", { timestamp: ts, User: "Op@Example.com", Action: "DELETE", Details: "Removed" });
  for (const text of ["2026/12/19", "op@example.com", "delete", "removed", "warn"]) {
    assert.equal(row.searchText.includes(text), true, text);
  }
});

test("HTML に入れる文字はエスケープする", () => {
  const row = normalizeLogEntry("a", { timestamp: ts, User: "<b>", Action: "x", Details: "<script>" });
  assert.equal(row.html.includes("<script>"), false);
  assert.equal(row.html.includes("&lt;script&gt;"), true);
});

test("数値の timestamp が無い古いログは、Timestamp の文字列から日時を読む", () => {
  const row = normalizeLogEntry("a", { Timestamp: "2026-12-19T01:05:06+09:00", Action: "fetch" });
  assert.equal(row.timestamp, ts);
});
