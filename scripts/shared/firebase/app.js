// app.js: Firebase アプリを1つだけ作って共有します。
import { initializeApp, getApps, getApp } from "./sdk-app.js";
import { FIREBASE_CONFIG } from "../firebase-config.js";

/**
 * Firebase アプリを返します。まだ作られていなければ、共通の設定（FIREBASE_CONFIG）で作ります。
 * 同じページで何度呼んでも、同じアプリを返します。
 * @returns {import("firebase/app").FirebaseApp}
 */
export function getFirebaseApp() {
  return getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
}
