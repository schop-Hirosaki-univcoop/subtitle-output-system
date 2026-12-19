// display-asset.js: ディスプレイのページ（display.html）があるかの確かめの状態です。
// 「確かめたか」「確かめている途中か」「あったか」を別々の旗で持つと、ありえない組み合わせ（確かめていないのに無い等）が作れるので、1つの文字列で持つ。

/** @typedef {"unchecked" | "checking" | "available" | "missing" | "unknown"} DisplayAssetStatus */

export const DISPLAY_ASSET = Object.freeze({
  UNCHECKED: "unchecked",
  CHECKING: "checking",
  AVAILABLE: "available",
  MISSING: "missing",
  /** 確かめたが、通信の失敗などで分からなかった（無いとは扱わない） */
  UNKNOWN: "unknown"
});

/**
 * 確かめた結果（true・false・それ以外）を状態にします。
 * @returns {DisplayAssetStatus}
 */
export function displayAssetStatusFrom(result) {
  if (result === true) return DISPLAY_ASSET.AVAILABLE;
  if (result === false) return DISPLAY_ASSET.MISSING;
  return DISPLAY_ASSET.UNKNOWN;
}

/** display.html が無いと分かっているか（無いときだけ送出・固定を止める） */
export function isDisplayAssetMissing(status) {
  return status === DISPLAY_ASSET.MISSING;
}
