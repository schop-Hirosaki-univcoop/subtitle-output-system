// code.gs のバックアップ・復元を、セルの上限（50,000 文字）を持つ表の代わりで確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const CELL_LIMIT = 50000;

function createSheet(rows = []) {
  const data = rows.map((row) => [...row]);
  const check = (value) => {
    if (typeof value === "string" && value.length > CELL_LIMIT) {
      throw new Error(`Your input contains more than the maximum of ${CELL_LIMIT} characters in a single cell.`);
    }
  };
  const range = (row, column, numRows = 1, numColumns = 1) => ({
    getValues: () =>
      Array.from({ length: numRows }, (_, r) =>
        Array.from({ length: numColumns }, (_, c) => data[row - 1 + r]?.[column - 1 + c] ?? "")
      ),
    setValues: (values) => {
      values.flat().forEach(check);
      values.forEach((line, r) =>
        line.forEach((value, c) => {
          data[row - 1 + r] ||= [];
          data[row - 1 + r][column - 1 + c] = value;
        })
      );
    },
    setNumberFormat: () => {}
  });
  return {
    data,
    getLastRow: () => data.length,
    appendRow: (row) => {
      row.forEach(check);
      data.push([...row]);
    },
    getRange: range
  };
}

function loadGas({ snapshot, sheets }) {
  const written = [];
  const context = vm.createContext({
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name) => sheets.get(name) || null,
        insertSheet: (name) => {
          const sheet = createSheet();
          sheets.set(name, sheet);
          return sheet;
        }
      })
    },
    Utilities: { getUuid: () => crypto.randomUUID() }
  });
  vm.runInContext(fs.readFileSync(new URL("../code.gs", import.meta.url), "utf8"), context);
  context.getFirebaseAccessToken_ = () => "token";
  context.fetchRtdb_ = () => snapshot;
  // vm の中の JSON.parse で作ったものは別の世界のオブジェクトなので、比べられる形にする
  context.putRtdb_ = (path, data) => written.push({ path, data: JSON.parse(JSON.stringify(data)) });
  context.toIsoJst_ = (date) => date.toISOString();
  return { context, written };
}

const bigSnapshot = () => ({
  questions: {
    normal: Object.fromEntries(
      Array.from({ length: 1500 }, (_, index) => [`q${index}`, { uid: `q${index}`, name: "名前", question: "=質問".repeat(30) }])
    )
  }
});

test("バックアップ: セルの上限を超える DB も、行に分けて保存し、そのまま復元できる", () => {
  const snapshot = bigSnapshot();
  assert.ok(JSON.stringify(snapshot).length > CELL_LIMIT * 2);
  const sheets = new Map();
  const { context, written } = loadGas({ snapshot, sheets });
  const result = context.backupRealtimeDatabase_();
  assert.ok(result.parts >= 3);
  assert.equal(sheets.get("rtdbBackups").getLastRow(), 1 + result.parts);
  context.restoreRealtimeDatabase_();
  assert.equal(written.length, 1);
  assert.equal(written[0].path, "");
  assert.deepEqual(written[0].data, snapshot);
});

test("バックアップ: 最新の回を復元する。最新の回の行が欠けていれば、その前の回を使う", () => {
  const sheets = new Map();
  const first = loadGas({ snapshot: { v: 1 }, sheets });
  first.context.backupRealtimeDatabase_();
  const second = loadGas({ snapshot: { v: 2 }, sheets });
  second.context.backupRealtimeDatabase_();
  second.context.restoreRealtimeDatabase_();
  assert.deepEqual(second.written[0].data, { v: 2 });
  // 途中で失敗した保存（3つに分けたうちの1つ目だけ）
  sheets.get("rtdbBackups").data.push([new Date(), "broken", 1, 3, "{\"v\":"]);
  second.context.restoreRealtimeDatabase_();
  assert.deepEqual(second.written[1].data, { v: 2 });
});

test("バックアップ: 新しいシートが無ければ、以前の backups シートの最後の行を復元する。どちらも無ければエラー", () => {
  const sheets = new Map([["backups", createSheet([["Timestamp", "Data"], [new Date(), "{\"old\":true}"]])]]);
  const { context, written } = loadGas({ snapshot: {}, sheets });
  context.restoreRealtimeDatabase_();
  assert.deepEqual(written[0].data, { old: true });
  const empty = loadGas({ snapshot: {}, sheets: new Map() });
  assert.throws(() => empty.context.restoreRealtimeDatabase_(), /バックアップが存在しません/);
});

test("バックアップ: 区切り方（40,000 文字ずつ。空なら1つ）", () => {
  const { context } = loadGas({ snapshot: {}, sheets: new Map() });
  assert.deepEqual(Array.from(context.splitIntoChunks_("", 4)), [""]);
  assert.deepEqual(Array.from(context.splitIntoChunks_("abcdefghij", 4)), ["abcd", "efgh", "ij"]);
});
