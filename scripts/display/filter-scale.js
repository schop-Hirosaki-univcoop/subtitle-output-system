// filter-scale.js: 縁取りの SVG のフィルター（display.html の .telop-filters）を、画面の幅に合わせます。
// SVG のフィルターのぼかしの値（stdDeviation）は px で、vw のように画面の幅について来ない。
// 1920×1080 での値を data-base に書いておき、画面の幅が変わったら「画面の幅 ÷ 1920」倍にして掛け直す。

export const FILTER_BASE_WIDTH = 1920;

/**
 * 1920 基準の値を、画面の幅に合わせた値にします。
 * @param {number} base 1920×1080 での値
 * @param {number} width 画面の幅
 */
export function scaleFilterValue(base, width) {
  if (!(base > 0) || !(width > 0)) return base;
  return Math.round(((base * width) / FILTER_BASE_WIDTH) * 1000) / 1000;
}

/**
 * 画面の幅が変わるたびに、フィルターのぼかしの値を掛け直します。
 * @param {Document} document
 */
export function watchFilterScale(document) {
  const window = document.defaultView;
  const blurs = [...document.querySelectorAll(".telop-filters [data-base]")];
  if (!blurs.length) return;
  let lastWidth = 0;
  const apply = () => {
    const width = document.documentElement.clientWidth || window.innerWidth;
    if (!width || width === lastWidth) return;
    lastWidth = width;
    for (const el of blurs) {
      el.setAttribute("stdDeviation", String(scaleFilterValue(Number(el.dataset.base), width)));
    }
  };
  apply();
  window.addEventListener("resize", apply);
}
