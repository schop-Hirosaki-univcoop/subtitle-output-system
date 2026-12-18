// fullscreen-preference.js: ログインのたびの「フルスクリーンにするか」の確認を減らすため、前回の選択を覚えます。
//
// - 初めて：確認を出す
// - 前回「通常表示」：確認を出さない
// - 前回「フルスクリーン」：確認を出さず、最初に画面を操作したときにフルスクリーンにする
//   （ブラウザの決まりで、利用者の操作なしにはフルスクリーンにできない）
// - フルスクリーンが使えないブラウザ：確認を出さない

export const FULLSCREEN_PREFERENCE_KEY = "events:fullscreen-preference";
export const FULLSCREEN_PREFERENCES = ["fullscreen", "normal"];

/**
 * @param {Pick<Storage, "getItem"> | null | undefined} storage
 * @returns {"fullscreen" | "normal" | ""}
 */
export function readFullscreenPreference(storage) {
  try {
    const value = storage?.getItem(FULLSCREEN_PREFERENCE_KEY) || "";
    return FULLSCREEN_PREFERENCES.includes(value) ? value : "";
  } catch {
    return "";
  }
}

/**
 * @param {Pick<Storage, "setItem"> | null | undefined} storage
 * @param {"fullscreen" | "normal"} value
 */
export function writeFullscreenPreference(storage, value) {
  if (!FULLSCREEN_PREFERENCES.includes(value)) return;
  try {
    storage?.setItem(FULLSCREEN_PREFERENCE_KEY, value);
  } catch {
    // 保存できない（プライベートブラウズなど）ときは、毎回確認するだけ
  }
}

/**
 * ログインしたときにどうするかを決めます。
 * @param {{ preference: string, supported: boolean }} input
 * @returns {"ask" | "enter-on-first-input" | "none"}
 */
export function decideFullscreenOnLogin({ preference, supported }) {
  if (!supported) return "none";
  if (preference === "normal") return "none";
  if (preference === "fullscreen") return "enter-on-first-input";
  return "ask";
}
