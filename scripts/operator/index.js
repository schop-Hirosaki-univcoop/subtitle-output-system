// index.js: オペレーター画面の初期化とルーティング入口を定義します。
import { OperatorApp } from "./app.js";
import { mountOperatorUi } from "../../src/operator/mount.js";
import { initDictionary } from "../../src/operator/dictionary.js";
import { setLogsPanelActive } from "../../src/operator/logs.js";
import { toggleSideTelopPanel, initSideTelop } from "../../src/operator/side-telop.js";
import { watch } from "vue";
import { operatorContext } from "../../src/events/operator-embed.js";
import { operatorContextSignature } from "../../src/lib/operator-context.js";

// 埋め込み環境でも動作する OperatorApp を生成し、画面初期化を実行します。
const app = new OperatorApp();
app.init();
// 画面の部品は Vue で描く（質問の一覧・ルビ辞書・Pick Up・テロップ操作・右サイドテロップ・操作ログ・バナー・確認・知らせ）。
// OperatorApp の生成直後にマウントするので、質問の一覧を取りこぼさない
mountOperatorUi(app);
// 右サイドテロップは、扱っている日程の文言を購読する（ログインしている間）
initSideTelop();
// ルビ辞書は、ログインしている間ずっと購読する（パネルと、送出中の表示のルビ）
initDictionary();

// events の画面で選んでいるもの（文脈）が変わったら、テロップ操作の state に入れる
watch(
  () => operatorContextSignature(operatorContext.value),
  () => app.contextManager.applyEventsContext(operatorContext.value)
);

if (typeof window !== "undefined") {
  // 埋め込み先から操作できるよう operatorEmbed API を提供します。
  window.operatorEmbed = {
    app,
    waitUntilReady() {
      return app.contextManager.waitUntilReady();
    },
    /**
     * 操作ログのパネルを開いた・閉じたとき（events の画面のパネルの切り替えから）。真偽値のときだけ。
     * ルビ辞書は、ログインしている間ずっと購読している（送出中の表示のルビにも使う）ので、開いたかは使わない
     */
    setToolPanelsActive({ logs } = {}) {
      if (typeof logs === "boolean") setLogsPanelActive(logs);
    },
    /** 右サイドテロップの欄を開く（たたんでいれば開く。events の画面の Alt+T から） */
    openSideTelopPanel() {
      toggleSideTelopPanel(true);
    },
    reset() {
      // 埋め込み先が初期状態へ戻したい場合に備えて状態をクリアします。
      try {
        app.redirectingToIndex = false;
        app.embedReadyDeferred = null;
        app.authManager.showLoggedOutState();
      } catch (error) {
        console.error("operatorEmbed.reset failed", error);
      }
    }
  };
}
