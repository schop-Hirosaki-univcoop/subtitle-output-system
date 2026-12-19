// gas-server.mjs: code.gs をそのまま Node で動かす、ローカルの確認環境用の GAS です。
// 画面からの POST を doPost に渡し、GAS の外部への接続は次のように置き換えます（それ以外の外部への接続はエラーにします）。
//   - Realtime Database（FIREBASE_DB_URL）     → Database エミュレータ（管理者の権限で読み書き）
//   - ID トークンの確認（identitytoolkit）       → Auth エミュレータ
//   - サービスアカウントのトークン（oauth2）     → 使わない（エミュレータは owner で通る）
//   - スプレッドシート（users・バックアップ）   → メモリ上の表（users は seed-data.mjs の operators）
// GAS と同じく、リクエストは1件ずつ順に処理します（UrlFetchApp は同期なので curl で呼びます）。
// 使い方は docs/local-emulator.md を参照してください。
import fs from "node:fs";
import http from "node:http";
import vm from "node:vm";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { LOCAL, USERS_SHEET } from "./seed-data.mjs";

const CODE_GS_PATH = fileURLToPath(new URL("../../code.gs", import.meta.url));
const FAKE_DB_URL = "https://local-emulator-database.invalid";

const SCRIPT_PROPERTIES = {
  FIREBASE_DB_URL: FAKE_DB_URL,
  FIREBASE_WEB_API_KEY: "demo-api-key",
  CLIENT_EMAIL: "local-gas@demo-subtitle.invalid",
  PRIVATE_KEY: "local",
  // バックアップと復元をローカルで試せるように、確認用のオペレーターを全員入れる
  SUPER_ADMIN_EMAILS: USERS_SHEET.slice(1).map((row) => row[0]).join(","),
  ALLOWED_EMAIL_DOMAINS: ""
};

// --- UrlFetchApp ---------------------------------------------------------

/**
 * GAS の宛先を、ローカルの宛先に置き換えます。置き換えられない宛先はエラーにします（本番に出ていかないように）。
 * @returns {{ url: string, headers: Record<string, string> } | { response: { code: number, body: string } }}
 */
function routeRequest(url, headers) {
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    return { response: { code: 200, body: JSON.stringify({ access_token: "owner", expires_in: 3600 }) } };
  }
  if (url.startsWith("https://identitytoolkit.googleapis.com/")) {
    const rest = url.slice("https://".length);
    return { url: `${LOCAL.authUrl}/${rest}`, headers };
  }
  if (url.startsWith(FAKE_DB_URL)) {
    const target = new URL(`${LOCAL.databaseUrl}${url.slice(FAKE_DB_URL.length)}`);
    target.searchParams.set("ns", LOCAL.databaseNamespace);
    // エミュレータでは "Bearer owner" がルールを通らない管理者の権限になる（本番の GAS のサービスアカウントの代わり）
    return { url: target.toString(), headers: { ...headers, Authorization: "Bearer owner" } };
  }
  throw new Error(`ローカルの GAS からは外部に接続しません: ${url}`);
}

function fetchSync(url, options = {}) {
  const method = String(options.method || "get").toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (options.contentType) {
    headers["Content-Type"] = options.contentType;
  }
  const routed = routeRequest(url, headers);
  let code;
  let body;
  if (routed.response) {
    ({ code, body } = routed.response);
  } else {
    const args = ["-sS", "-X", method, "-w", "\n%{http_code}"];
    Object.entries(routed.headers).forEach(([key, value]) => args.push("-H", `${key}: ${value}`));
    const payload = options.payload == null ? null : String(options.payload);
    if (payload !== null) {
      args.push("--data-binary", "@-");
    }
    args.push(routed.url);
    const result = spawnSync("curl", args, { input: payload ?? undefined, encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`curl failed: ${result.stderr}`);
    }
    const index = result.stdout.lastIndexOf("\n");
    body = result.stdout.slice(0, index);
    code = Number(result.stdout.slice(index + 1));
  }
  if (code >= 400 && options.muteHttpExceptions !== true) {
    throw new Error(`Request failed for ${url} returned code ${code}. ${body}`);
  }
  return {
    getResponseCode: () => code,
    getContentText: () => body,
    getHeaders: () => ({})
  };
}

// --- SpreadsheetApp（メモリ上の表） ---------------------------------------

// 本物のスプレッドシートと同じく、1つのセルは 50,000 文字まで
const CELL_CHARACTER_LIMIT = 50000;
function checkCell(value) {
  if (typeof value === "string" && value.length > CELL_CHARACTER_LIMIT) {
    throw new Error(`Your input contains more than the maximum of ${CELL_CHARACTER_LIMIT} characters in a single cell.`);
  }
}

function createSheet(name, rows = []) {
  const data = rows.map((row) => [...row]);
  const width = () => data.reduce((max, row) => Math.max(max, row.length), 0);
  const range = (row, column, numRows = 1, numColumns = 1) => ({
    getValues: () =>
      Array.from({ length: numRows }, (_, r) =>
        Array.from({ length: numColumns }, (_, c) => data[row - 1 + r]?.[column - 1 + c] ?? "")
      ),
    setValues: (values) => {
      values.flat().forEach(checkCell);
      values.forEach((line, r) =>
        line.forEach((value, c) => {
          data[row - 1 + r] ||= [];
          data[row - 1 + r][column - 1 + c] = value;
        })
      );
    },
    setNumberFormat: () => {},
    clearContent: () => {
      for (let r = 0; r < numRows; r += 1) {
        for (let c = 0; c < numColumns; c += 1) {
          if (data[row - 1 + r]) data[row - 1 + r][column - 1 + c] = "";
        }
      }
    }
  });
  return {
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => width(),
    appendRow: (row) => {
      row.forEach(checkCell);
      data.push([...row]);
    },
    getRange: range,
    getDataRange: () => range(1, 1, data.length, width())
  };
}

const sheets = new Map([["users", createSheet("users", USERS_SHEET)]]);
const spreadsheet = {
  getSheetByName: (name) => sheets.get(name) || null,
  insertSheet: (name) => {
    const sheet = createSheet(name);
    sheets.set(name, sheet);
    return sheet;
  },
  getFormUrl: () => null
};

// --- そのほかの GAS のサービス ---------------------------------------------

const toBytes = (value) =>
  typeof value === "string" ? Buffer.from(value, "utf8") : Buffer.from(Array.from(value, (b) => b & 0xff));
const toSignedBytes = (buffer) => Array.from(buffer, (b) => (b > 127 ? b - 256 : b));

function formatDate(date, timeZone, pattern) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  const offset = timeZone === "Asia/Tokyo" ? "+09:00" : "Z";
  return pattern
    .replace(/'([^']*)'/g, "$1")
    .replace("yyyy", parts.year)
    .replace("MM", parts.month)
    .replace("dd", parts.day)
    .replace("HH", parts.hour)
    .replace("mm", parts.minute)
    .replace("ss", parts.second)
    .replace("XXX", offset);
}

// CacheService のスクリプトキャッシュ（メモリに置く。期限が来たら消える）
const scriptCacheEntries = new Map();
const scriptCache = {
  get: (key) => {
    const entry = scriptCacheEntries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      scriptCacheEntries.delete(key);
      return null;
    }
    return entry.value;
  },
  put: (key, value, seconds = 600) => {
    scriptCacheEntries.set(key, { value: String(value), expiresAt: Date.now() + Number(seconds) * 1000 });
  },
  remove: (key) => scriptCacheEntries.delete(key)
};

const gasServices = {
  console,
  CacheService: { getScriptCache: () => scriptCache },
  Logger: { log: (...args) => console.log("[GAS]", ...args) },
  UrlFetchApp: { fetch: fetchSync },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (key) => SCRIPT_PROPERTIES[key] ?? null,
      setProperty: (key, value) => {
        SCRIPT_PROPERTIES[key] = String(value);
      },
      getProperties: () => ({ ...SCRIPT_PROPERTIES })
    })
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
  LockService: {
    getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true })
  },
  ContentService: {
    MimeType: { JSON: "application/json", TEXT: "text/plain" },
    createTextOutput: (content = "") => {
      const output = {
        content: String(content),
        mimeType: "text/plain",
        setMimeType(type) {
          output.mimeType = type;
          return output;
        },
        getContent: () => output.content
      };
      return output;
    }
  },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    sleep: () => {},
    base64Encode: (value) => toBytes(value).toString("base64"),
    base64EncodeWebSafe: (value) => toBytes(value).toString("base64url"),
    base64Decode: (value) => toSignedBytes(Buffer.from(value, "base64")),
    base64DecodeWebSafe: (value) => toSignedBytes(Buffer.from(value, "base64url")),
    newBlob: (value) => ({ getDataAsString: () => toBytes(value).toString("utf8"), getBytes: () => toSignedBytes(toBytes(value)) }),
    computeRsaSha256Signature: () => [],
    DigestAlgorithm: { SHA_256: "sha256" },
    Charset: { UTF_8: "utf8" },
    computeDigest: (algorithm, value) => toSignedBytes(crypto.createHash(algorithm).update(toBytes(value)).digest()),
    formatDate
  }
};

const context = vm.createContext({ ...gasServices });
vm.runInContext(fs.readFileSync(CODE_GS_PATH, "utf8"), context, { filename: "code.gs" });

// --- HTTP サーバー ---------------------------------------------------------

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const contents = Buffer.concat(chunks).toString("utf8");
    const url = new URL(req.url, LOCAL.gasUrl);
    const event = {
      parameter: Object.fromEntries(url.searchParams),
      postData: { contents, type: req.headers["content-type"] || "text/plain" }
    };
    let output;
    try {
      output = req.method === "POST" ? context.doPost(event) : context.doGet(event);
    } catch (error) {
      output = { getContent: () => JSON.stringify({ success: false, error: String(error?.message || error) }) };
    }
    res.writeHead(200, { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" });
    res.end(output?.getContent?.() ?? "");
  });
});

const { port, hostname } = new URL(LOCAL.gasUrl);
server.listen(Number(port), hostname, () => {
  console.log(`ローカルの GAS（code.gs）: ${LOCAL.gasUrl}`);
});
