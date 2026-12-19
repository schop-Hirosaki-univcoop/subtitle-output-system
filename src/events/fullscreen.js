// fullscreen.js: events の画面のフルスクリーンです。
// - ヘッダーのボタン（HeaderActions.vue）と F キーで切り替え、ボタンの状態を shellState に合わせる
// - ログインしたときの「表示モードを選択」の確認。前回の選択を覚え、聞くのは初めてのときだけ（fullscreen-preference.js）
import { shellState } from "./shell-state.js";
import { authState } from "./auth-state.js";
import { openDialog, closeDialog } from "./dialog-state.js";
import { decideFullscreenOnLogin, readFullscreenPreference, writeFullscreenPreference } from "./fullscreen-preference.js";

const PROMPT_DIALOG_ID = "flow-fullscreen-dialog";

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

/** フルスクリーンのボタンの状態を合わせる */
function updateButton() {
  const supported = isFullscreenSupported();
  shellState.header.fullscreenSupported = supported;
  shellState.header.fullscreenActive = supported && isFullscreenActive();
}

function handleError(event) {
  updateButton();
  console.error("フルスクリーンにできませんでした", event);
}

/** ボタンや F で切り替え、次回ログインしたときの選択として覚える */
export async function toggleFullscreen() {
  if (!isFullscreenSupported()) {
    updateButton();
    return;
  }
  const active = isFullscreenActive();
  writeFullscreenPreference(preferenceStorage(), active ? "normal" : "fullscreen");
  try {
    await (active ? exitFullscreen() : enterFullscreen());
  } finally {
    updateButton();
  }
}

/**
 * 前回フルスクリーンを選んでいたとき：最初に画面を操作したときにフルスクリーンにする
 * （ブラウザの決まりで、操作なしにはフルスクリーンにできない）
 */
function enterOnFirstInput() {
  const handler = (event) => {
    // F はフルスクリーンの切り替えのキー。二重に切り替えないよう、そちらに任せる
    if (event.type === "keydown" && (event.key === "f" || event.key === "F")) return;
    document.removeEventListener("pointerdown", handler, true);
    document.removeEventListener("keydown", handler, true);
    if (isFullscreenActive()) return;
    enterFullscreen()
      .catch((error) => console.error("フルスクリーンにできませんでした", error))
      .finally(updateButton);
  };
  document.addEventListener("pointerdown", handler, true);
  document.addEventListener("keydown", handler, true);
}

/** 確認を出した人（同じログインの間は1回だけ聞く） */
let promptedUid = "";

/** ログインしたとき：前回の選択に従う（初めてなら確認を出す） */
export function promptFullscreenOnLogin() {
  const uid = authState.user?.uid || "";
  if (!uid || promptedUid === uid) return;
  promptedUid = uid;
  const decision = decideFullscreenOnLogin({
    preference: readFullscreenPreference(preferenceStorage()),
    supported: isFullscreenSupported()
  });
  if (decision === "enter-on-first-input") {
    enterOnFirstInput();
  } else if (decision === "ask") {
    openDialog(PROMPT_DIALOG_ID);
  }
}

/** 確認で「フルスクリーンで続行」（F） */
export async function chooseFullscreen() {
  writeFullscreenPreference(preferenceStorage(), "fullscreen");
  closeDialog(PROMPT_DIALOG_ID);
  try {
    await enterFullscreen();
  } catch (error) {
    console.error("フルスクリーンにできませんでした", error);
  }
  updateButton();
}

/** 確認で「通常表示のまま」（N） */
export function chooseNormal() {
  writeFullscreenPreference(preferenceStorage(), "normal");
  closeDialog(PROMPT_DIALOG_ID);
  updateButton();
}

/** 確認のダイアログが開いているか（F・N のキーで答えるため） */
export function isFullscreenPromptOpen(activeDialogId) {
  return activeDialogId === PROMPT_DIALOG_ID;
}

/** ブラウザの知らせを見張り始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initFullscreen() {
  updateButton();
  CHANGE_EVENTS.forEach((type) => document.addEventListener(type, updateButton));
  ERROR_EVENTS.forEach((type) => document.addEventListener(type, handleError));
  return () => {
    CHANGE_EVENTS.forEach((type) => document.removeEventListener(type, updateButton));
    ERROR_EVENTS.forEach((type) => document.removeEventListener(type, handleError));
  };
}
