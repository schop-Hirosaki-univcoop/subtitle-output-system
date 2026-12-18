// firebase.js: 質問フォーム用のFirebase接続と参照生成を司ります。
import { getDatabase } from "../shared/firebase/sdk-database.js";
import { getFirebaseApp } from "../shared/firebase/app.js";

/**
 * 共通の Firebase アプリの Realtime Database インスタンスを返します。
 * @returns {import("firebase/database").Database}
 */
export function getDatabaseInstance() {
  return getDatabase(getFirebaseApp());
}
