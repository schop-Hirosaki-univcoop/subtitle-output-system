// index.js: オペレーター画面の初期化とルーティング入口を定義します。
import { OperatorApp } from "./app.js";
import { mountQuestionList } from "../../src/mount-question-list.js";
import { mountToolLists } from "../../src/mount-tool-lists.js";
import { mountTelopControls } from "../../src/mount-telop-controls.js";
import { mountSideTelop } from "../../src/mount-side-telop.js";
import { mountLogs } from "../../src/mount-logs.js";
import { mountChannelBanner } from "../../src/mount-channel-banner.js";
import { mountConfirmDialog } from "../../src/mount-confirm-dialog.js";
import { mountToasts } from "../../src/mount-toasts.js";

// 埋め込み環境でも動作する OperatorApp を生成し、画面初期化を実行します。
const app = new OperatorApp();
app.init();
// 質問一覧は Vue が描画します。OperatorApp の生成直後にマウントするため、待ち時間による取りこぼしがありません。
mountQuestionList(app, app.dom?.cardsContainer);
// ルビ辞書と Pick Up Question の一覧も Vue が描く
mountToolLists(app);
// テロップ操作パネルの帯・操作のバー・全選択も Vue が描く
mountTelopControls(app);
mountSideTelop(app);
// 操作ログのパネルも Vue が描く
mountLogs(app);
// バナーの「オペレーターの選択状況」も Vue が描く
mountChannelBanner(app);
// 確認のダイアログの中身も Vue が描く（開閉は app.openConfirmDialog・finishConfirm）
mountConfirmDialog({
  idPrefix: "op",
  state: app.confirmDialogState,
  accept: () => app.finishConfirm(true),
  cancel: () => app.finishConfirm(false)
});
// 知らせ（トースト）も Vue が描く
mountToasts();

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
