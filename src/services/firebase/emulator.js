// emulator.js: ローカルの確認環境（Firebase エミュレータとローカルの GAS）につなぐための設定です。
// `npm run dev:local` で開いたときだけ有効になります（Vite の開発サーバーで VITE_FIREBASE_EMULATOR=true のとき）。
// 本番のビルド（npm run build）では import.meta.env.DEV が false になるため、必ず無効です。
// 有効なときは、デモ用のプロジェクト（demo-subtitle）を使うため、本番の Firebase には一切つながりません。
// 仕組みと使い方は docs/local-emulator.md を参照してください。

const env = (typeof import.meta !== "undefined" && import.meta.env) || {};
const isLocalHost =
  typeof location !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

/** ローカルの確認環境につなぐかどうか */
export const EMULATOR_ENABLED = Boolean(env.DEV) && env.VITE_FIREBASE_EMULATOR === "true" && isLocalHost;

/** ローカルの確認環境の接続先（firebase.json の emulators と tools/local/ の設定と揃える） */
export const EMULATOR_SETTINGS = Object.freeze({
  projectId: "demo-subtitle",
  databaseHost: "127.0.0.1",
  databasePort: 9000,
  authUrl: "http://127.0.0.1:9099",
  gasUrl: "http://127.0.0.1:8787"
});

/** エミュレータの Realtime Database の名前（デモ用プロジェクトの既定のデータベース） */
export const EMULATOR_DATABASE_NAMESPACE = `${EMULATOR_SETTINGS.projectId}-default-rtdb`;

/**
 * ローカルの確認環境では、デモ用のプロジェクトの設定に置き換えます。
 * @param {Record<string, string>} config 本番の設定
 * @param {boolean} [enabled]
 * @returns {Record<string, string>}
 */
export function resolveFirebaseConfig(config, enabled = EMULATOR_ENABLED) {
  if (!enabled) {
    return config;
  }
  return {
    ...config,
    apiKey: "demo-api-key",
    authDomain: `${EMULATOR_SETTINGS.projectId}.firebaseapp.com`,
    databaseURL: `https://${EMULATOR_DATABASE_NAMESPACE}.firebaseio.com`,
    projectId: EMULATOR_SETTINGS.projectId
  };
}
