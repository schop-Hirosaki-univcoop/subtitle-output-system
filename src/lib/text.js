// text.js: 値を「前後の空白を除いた文字列」にします（null・undefined は ""）。画面のどこでも、これ1つを使う。
// 前後の空白を残したいとき（入力中の文字など）は使わない。

/** @param {unknown} value */
export function ensureString(value) {
  return String(value ?? "").trim();
}
