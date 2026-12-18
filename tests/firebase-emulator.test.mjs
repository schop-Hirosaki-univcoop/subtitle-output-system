import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  EMULATOR_ENABLED,
  EMULATOR_SETTINGS,
  EMULATOR_DATABASE_NAMESPACE,
  resolveFirebaseConfig
} from "../scripts/shared/firebase/emulator.js";
import { FIREBASE_CONFIG } from "../scripts/shared/firebase-config.js";
import { LOCAL } from "../tools/local/seed-data.mjs";

test("エミュレータ: Vite の開発サーバー以外（テスト・本番のビルド）では無効", () => {
  assert.equal(EMULATOR_ENABLED, false);
  assert.equal(resolveFirebaseConfig(FIREBASE_CONFIG), FIREBASE_CONFIG);
});

test("エミュレータ: 有効なときは、デモ用のプロジェクトとデータベースに置き換える", () => {
  const config = resolveFirebaseConfig(FIREBASE_CONFIG, true);
  assert.equal(config.projectId, "demo-subtitle");
  assert.equal(config.databaseURL, `https://${EMULATOR_DATABASE_NAMESPACE}.firebaseio.com`);
  assert.notEqual(config.apiKey, FIREBASE_CONFIG.apiKey);
});

test("エミュレータ: 画面・ローカルの GAS・firebase.json の接続先が揃っている", () => {
  const firebaseJson = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8"));
  assert.equal(LOCAL.projectId, EMULATOR_SETTINGS.projectId);
  assert.equal(LOCAL.databaseNamespace, EMULATOR_DATABASE_NAMESPACE);
  assert.equal(LOCAL.gasUrl, EMULATOR_SETTINGS.gasUrl);
  assert.equal(LOCAL.authUrl, EMULATOR_SETTINGS.authUrl);
  assert.equal(LOCAL.databaseUrl, `http://${EMULATOR_SETTINGS.databaseHost}:${EMULATOR_SETTINGS.databasePort}`);
  assert.equal(firebaseJson.emulators.database.port, EMULATOR_SETTINGS.databasePort);
  assert.equal(firebaseJson.emulators.auth.port, Number(new URL(EMULATOR_SETTINGS.authUrl).port));
});
