// index.js: オペレーター画面の初期化とルーティング入口を定義します。
import { OperatorApp } from "./app.js";
import { mountQuestionList } from "../../src/mount-question-list.js";

// 埋め込み環境でも動作する OperatorApp を生成し、画面初期化を実行します。
const app = new OperatorApp();
app.init();
// 質問一覧は Vue が描画します。OperatorApp の生成直後にマウントするため、待ち時間による取りこぼしがありません。
mountQuestionList(app, app.dom?.cardsContainer);

if (typeof window !== "undefined") {
  // 埋め込み先から操作できるよう operatorEmbed API を提供します。
  window.operatorEmbed = {
    app,
    setContext(context) {
      if (typeof console !== "undefined" && typeof console.log === "function") {
        console.log("[operatorEmbed.setContext] Called", {
          eventId: context?.eventId || "(empty)",
          scheduleId: context?.scheduleId || "(empty)",
          selectionConfirmed: context?.selectionConfirmed,
          hasApp: !!app,
          hasSetExternalContext: app ? typeof app.setExternalContext === "function" : false
        });
      }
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
