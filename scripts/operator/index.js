// index.js: オペレーター画面の初期化とルーティング入口を定義します。
import { OperatorApp } from "./app.js";
import { mountOperatorUi } from "../../src/operator/mount.js";

// 埋め込み環境でも動作する OperatorApp を生成し、画面初期化を実行します。
const app = new OperatorApp();
app.init();
// 画面の部品は Vue で描く（質問の一覧・ルビ辞書・Pick Up・テロップ操作・右サイドテロップ・操作ログ・バナー・確認・知らせ）。
// OperatorApp の生成直後にマウントするので、質問の一覧を取りこぼさない
mountOperatorUi(app);

if (typeof window !== "undefined") {
  // 埋め込み先から操作できるよう operatorEmbed API を提供します。
  window.operatorEmbed = {
    app,
    setContext(context) {
      if (app && typeof app.setExternalContext === "function") {
        return app.setExternalContext(context);
      } else {
        if (typeof console !== "undefined" && typeof console.warn === "function") {
          console.warn("[operatorEmbed.setContext] Cannot call setExternalContext", {
            hasApp: !!app,
            hasSetExternalContext: app ? typeof app.setExternalContext === "function" : false
          });
        }
      }
    },
    waitUntilReady() {
      return app.waitUntilReady();
    },
    reset() {
      // 埋め込み先が初期状態へ戻したい場合に備えて状態をクリアします。
      try {
        app.redirectingToIndex = false;
        app.embedReadyDeferred = null;
        app.showLoggedOutState();
      } catch (error) {
        console.error("operatorEmbed.reset failed", error);
      }
    }
  };
}
