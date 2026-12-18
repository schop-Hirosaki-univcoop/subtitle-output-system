// app.js: Firebase アプリを1つだけ作って共有します。
// ローカルの確認環境（emulator.js）では、デモ用のプロジェクトで作り、エミュレータにつなぎます。
import { initializeApp, getApps, getApp } from "./sdk-app.js";
import { getDatabase, connectDatabaseEmulator } from "./sdk-database.js";
import { connectAuthEmulator } from "./sdk-auth.js";
import { FIREBASE_CONFIG } from "../firebase-config.js";
import { EMULATOR_ENABLED, EMULATOR_SETTINGS, resolveFirebaseConfig } from "./emulator.js";

/**
 * Firebase アプリを返します。まだ作られていなければ、共通の設定（FIREBASE_CONFIG）で作ります。
 * 同じページで何度呼んでも、同じアプリを返します。
 * @returns {import("firebase/app").FirebaseApp}
 */
export function getFirebaseApp() {
  return getApps().length ? getApp() : initializeApp(resolveFirebaseConfig(FIREBASE_CONFIG));
}

// エミュレータへの接続は、インスタンスごとに最初の1回だけ（2回目はエラーになるため）
const connectedInstances = new WeakSet();

/**
 * 共通の Firebase アプリの Realtime Database を返します（データベースはこの関数で取得してください）。
 * @returns {import("firebase/database").Database}
 */
export function getFirebaseDatabase() {
  const database = getDatabase(getFirebaseApp());
  if (EMULATOR_ENABLED && !connectedInstances.has(database)) {
    connectDatabaseEmulator(database, EMULATOR_SETTINGS.databaseHost, EMULATOR_SETTINGS.databasePort);
    connectedInstances.add(database);
  }
  return database;
}

/**
 * ローカルの確認環境なら、認証をエミュレータにつなぎます。認証のインスタンスを作った直後に呼んでください。
 * @template T
 * @param {T} auth
 * @returns {T}
 */
export function prepareAuth(auth) {
  if (EMULATOR_ENABLED && auth && !connectedInstances.has(auth)) {
    connectAuthEmulator(auth, EMULATOR_SETTINGS.authUrl, { disableWarnings: true });
    connectedInstances.add(auth);
  }
  return auth;
}
