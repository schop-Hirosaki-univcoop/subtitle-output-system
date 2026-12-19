// tools/frame-utils.js: iframe連携やウィンドウメッセージングの補助処理を提供します。
/**
 * オペレーター画面を埋め込みで動かす準備をします（DOM の id の接頭辞 op- と、ドロワーの初期状態）。
 * すでに初期化済みの場合は何もせず、SSR環境では副作用を避けます。
 * @param {{ operatorTool?: Element|null }} dom
 */
export function prepareEmbeddedFrames(dom) {
  if (typeof document === "undefined") {
    return;
  }

  const html = document.documentElement;
  if (html) {
    if (!html.dataset.operatorEmbedPrefix) {
      html.dataset.operatorEmbedPrefix = "op-";
    }
  }

  if (document.body) {
    document.body.classList.add("dictionary-collapsed", "logs-collapsed");
    document.body.classList.remove("dictionary-open", "logs-open");
  }
}

/**
 * 埋め込みツールへリセット命令を送り、次のイベントに備えて状態をクリーンアップします。
 * window が無い環境では安全のため即座に終了します。
 */
export function resetEmbeddedFrames() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.operatorEmbed?.reset?.();
  } catch (error) {
    console.warn("Failed to reset operator tool state", error);
  }
}
