// fullscreen-manager.js: events の画面のフルスクリーンを受け持ちます。
// - ヘッダーのボタン（HeaderActions.vue）と F キーで切り替え、ボタンの状態を shellState に合わせる
// - ログインしたときの「表示モードを選択」の確認。前回の選択を覚え、聞くのは初めてのときだけ（src/events/fullscreen-preference.js）
import { shellState } from "../../../src/events/shell-state.js";
import {
  decideFullscreenOnLogin,
  readFullscreenPreference,
  writeFullscreenPreference
} from "../../../src/events/fullscreen-preference.js";
import { logError } from "../helpers.js";

const CHANGE_EVENTS = ["fullscreenchange", "webkitfullscreenchange"];
const ERROR_EVENTS = ["fullscreenerror", "webkitfullscreenerror"];

function preferenceStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** このブラウザでフルスクリーンにできるか */
export function isFullscreenSupported() {
  if (typeof document === "undefined") return false;
  const element = document.documentElement || document.body;
  return Boolean(
    document.fullscreenEnabled ||
      document.webkitFullscreenEnabled ||
      element?.requestFullscreen ||
      element?.webkitRequestFullscreen
  );
}

/** いまフルスクリーンか */
export function isFullscreenActive() {
  if (typeof document === "undefined") return false;
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

async function enterFullscreen() {
  const element = typeof document !== "undefined" ? document.documentElement || document.body : null;
  if (element?.requestFullscreen) {
    await element.requestFullscreen();
  } else if (element?.webkitRequestFullscreen) {
    element.webkitRequestFullscreen();
  }
}

async function exitFullscreen() {
  if (typeof document === "undefined") return;
  if (document.exitFullscreen) {
    await document.exitFullscreen();
  } else if (document.webkitExitFullscreen) {
    document.webkitExitFullscreen();
  }
}

export class EventFullscreenManager {
  /** @param {import('../app.js').EventAdminApp} app */
  constructor(app) {
    this.app = app;
    /** このログインで、もう確認を出したか（ログアウトで戻す） */
    this.promptShown = false;
    this.updateButton = this.updateButton.bind(this);
    this.handleError = this.handleError.bind(this);
  }

  /** ボタンと確認のダイアログ、ブラウザの知らせを結びます */
  bind() {
    this.updateButton();
    const { dom } = this.app;
    dom.fullscreenPromptEnterButton?.addEventListener("click", () => {
      this.choosePromptFullscreen().catch((error) => logError("Failed to handle fullscreen prompt", error));
    });
    dom.fullscreenPromptStayButton?.addEventListener("click", () => this.choosePromptNormal());
    if (typeof document === "undefined") return;
    CHANGE_EVENTS.forEach((type) => document.addEventListener(type, this.updateButton));
    ERROR_EVENTS.forEach((type) => document.addEventListener(type, this.handleError));
  }

  unbind() {
    if (typeof document === "undefined") return;
    CHANGE_EVENTS.forEach((type) => document.removeEventListener(type, this.updateButton));
    ERROR_EVENTS.forEach((type) => document.removeEventListener(type, this.handleError));
  }

  /** フルスクリーンのボタン（Vue）の状態を合わせます */
  updateButton() {
    const supported = isFullscreenSupported();
    shellState.header.fullscreenSupported = supported;
    shellState.header.fullscreenActive = supported && isFullscreenActive();
  }

  handleError(event) {
    this.updateButton();
    logError("Fullscreen operation failed", event);
  }

  /** ボタンや F で切り替え、次回ログインしたときの選択として覚えます */
  async toggle() {
    if (!isFullscreenSupported()) {
      this.updateButton();
      return;
    }
    const active = isFullscreenActive();
    writeFullscreenPreference(preferenceStorage(), active ? "normal" : "fullscreen");
    try {
      await (active ? exitFullscreen() : enterFullscreen());
    } finally {
      this.updateButton();
    }
  }

  /** ログインしたとき：前回の選択に従う（初めてなら確認を出す） */
  promptOnLogin() {
    if (this.promptShown) return;
    this.promptShown = true;
    const dialog = this.app.dom.fullscreenPromptDialog;
    if (!dialog) return;
    const decision = decideFullscreenOnLogin({
      preference: readFullscreenPreference(preferenceStorage()),
      supported: isFullscreenSupported()
    });
    if (decision === "enter-on-first-input") {
      this.enterOnFirstInput();
    } else if (decision === "ask") {
      this.app.openDialog(dialog);
    }
  }

  /**
   * 前回フルスクリーンを選んでいたとき：最初に画面を操作したときにフルスクリーンにする
   * （ブラウザの決まりで、操作なしにはフルスクリーンにできない）。
   */
  enterOnFirstInput() {
    if (typeof document === "undefined") return;
    const handler = (event) => {
      // F はフルスクリーンの切り替えのキー。二重に切り替えないよう、そちらに任せる
      if (event.type === "keydown" && (event.key === "f" || event.key === "F")) return;
      document.removeEventListener("pointerdown", handler, true);
      document.removeEventListener("keydown", handler, true);
      if (isFullscreenActive()) return;
      enterFullscreen()
        .catch((error) => logError("Failed to enter fullscreen on first input", error))
        .finally(() => this.updateButton());
    };
    document.addEventListener("pointerdown", handler, true);
    document.addEventListener("keydown", handler, true);
  }

  /** 確認で「フルスクリーンで続行」（F） */
  async choosePromptFullscreen() {
    writeFullscreenPreference(preferenceStorage(), "fullscreen");
    this.app.closeDialog(this.app.dom.fullscreenPromptDialog);
    try {
      await enterFullscreen();
    } catch (error) {
      logError("Failed to enter fullscreen from prompt", error);
    }
    this.updateButton();
  }

  /** 確認で「通常表示のまま」（N） */
  choosePromptNormal() {
    writeFullscreenPreference(preferenceStorage(), "normal");
    this.app.closeDialog(this.app.dom.fullscreenPromptDialog);
    this.updateButton();
  }
}
