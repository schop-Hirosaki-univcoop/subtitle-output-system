// rules.mjs: CSS のルール（TODO「これまでに決めたこと」の CSS の軸）を確かめます。
//
// ① 絶対単位（px・pt・pc・cm・mm・in・Q）は使わない。ルートの字の大きさも 100%（ブラウザの設定）に従う
// ② 長さ（rem・em）は 1 × 2ⁿ だけ（0.0625・0.125・0.25・0.5・1・2・4・8…）
//    - 画面の幅・高さに合わせる値（%・vw・vh など）は、幅・高さ・位置などのレイアウトのプロパティでだけ使える
//    - 余白（padding・margin・gap）・字・角丸・線・影などは、決まった大きさにする（画面幅で変わる値にしない）
// ③ padding は1つの書き方（`padding: V H`）だけにし、H は V の2倍（または `padding: 0`）
// ⑤ 字の大きさは 0.75・0.875・1・1.125・1.25・1.5rem（12・14・16・18・20・24px）だけ
// ⑥ 角丸は、その要素の padding の小さい方の 1/2（丸い形はそのまま。radius.mjs）
// ⑦ 余白（padding・margin・gap）は、役割の変数（--space-*・--padding-*）か 0・auto で書く（checkSpacing）
//
// ④（モダン CSS か Vue で表せるものを JS で作らない）は CSS では確かめられないので、レビューで見る。
import postcss from "postcss";
import { checkRadius, collectPaddingBySelector } from "./radius.mjs";

export const ABSOLUTE_UNITS = ["px", "pt", "pc", "cm", "mm", "in", "q"];
export const FONT_SIZES_REM = [0.75, 0.875, 1, 1.125, 1.25, 1.5];
export const VIEWPORT_UNITS = ["vw", "vh", "vmin", "vmax", "dvh", "svh", "lvh", "dvw", "svw", "lvw", "cqw", "cqh", "cqi", "cqb"];

/** 幅・高さ・位置など、画面や親の大きさに合わせてよいプロパティ */
const LAYOUT_PROPS = new Set([
  "width", "height", "min-width", "max-width", "min-height", "max-height",
  "inline-size", "block-size", "min-inline-size", "max-inline-size", "min-block-size", "max-block-size",
  "inset", "inset-inline", "inset-block", "inset-inline-start", "inset-inline-end", "inset-block-start", "inset-block-end",
  "top", "right", "bottom", "left", "flex", "flex-basis",
  "grid-template-columns", "grid-template-rows", "grid-auto-columns", "grid-auto-rows", "grid-template", "grid",
  "transform", "translate", "background-position", "background-size", "background", "object-position",
  "mask", "mask-image", "mask-size", "mask-position", "-webkit-mask", "-webkit-mask-image",
  "transform-origin", "perspective-origin", "clip-path", "aspect-ratio"
]);

/** 角丸は、丸（50%）だけ % を使える */
const PERCENT_OK_PROPS = new Set(["border-radius"]);

const isPowerOfTwo = (value) => {
  if (value === 0) return true;
  const exponent = Math.log2(Math.abs(value));
  return Math.abs(exponent - Math.round(exponent)) < 1e-9;
};

const NUMBER_WITH_UNIT = /(-?\d*\.?\d+(?:e-?\d+)?)([a-z%]+)/gi;

function stripStrings(value) {
  // url(...) や文字列の中の数字は見ない
  return value.replace(/url\([^)]*\)/gi, "url()").replace(/"[^"]*"|'[^']*'/g, '""');
}

/**
 * 1つの値の中の長さを確かめます。
 * @returns {string[]} 違反の説明
 */
function checkLengths(prop, value) {
  const problems = [];
  const text = stripStrings(value);
  const isLayout = LAYOUT_PROPS.has(prop) || prop.startsWith("--");
  // 字の大きさ（と、その基準の変数 --font-size-*）は checkFontSize で確かめる（ルートの 100% など）
  if (prop === "font-size" || prop.startsWith("--font-size")) return problems.concat(
    Array.from(text.matchAll(NUMBER_WITH_UNIT))
      .filter((match) => ABSOLUTE_UNITS.includes(match[2].toLowerCase()))
      .map((match) => `絶対単位 ${match[0]}`)
  );
  for (const match of text.matchAll(NUMBER_WITH_UNIT)) {
    const number = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (ABSOLUTE_UNITS.includes(unit)) {
      problems.push(`絶対単位 ${match[0]}`);
    } else if (unit === "rem" || unit === "em") {
      // 字の大きさは別のリスト（checkFontSize）で確かめる
      if (prop !== "font-size" && !isPowerOfTwo(number)) problems.push(`2のべき乗でない長さ ${match[0]}`);
    } else if (VIEWPORT_UNITS.includes(unit)) {
      if (!isLayout) problems.push(`画面の大きさで変わる長さ ${match[0]}（レイアウトのプロパティでだけ使える）`);
    } else if (unit === "%") {
      if (!isLayout && !PERCENT_OK_PROPS.has(prop) && !/^(color|background-color|opacity|filter|backdrop-filter|transition|animation)/.test(prop)) {
        // 色（color-mix など）や filter の % は長さではない
        if (!/color-mix|rgb|hsl|gradient|brightness|contrast|saturate|opacity|grayscale|invert|sepia/i.test(text)) {
          problems.push(`% の長さ ${match[0]}（レイアウトのプロパティでだけ使える）`);
        }
      }
    }
  }
  return problems;
}

function splitTopLevel(value) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of value.trim()) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (/\s/.test(char) && depth === 0) {
      if (current) parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function parseRem(token) {
  if (token === "0") return 0;
  const match = /^(-?\d*\.?\d+)rem$/.exec(token);
  return match ? Number(match[1]) : null;
}

/** var(--x) を、デザインの基準（tokens）の値に置き換えます。決まっていない変数はそのまま */
function resolveTokens(value, tokens) {
  return value.replace(/var\((--[\w-]+)\)/g, (whole, name) => (tokens.has(name) ? tokens.get(name) : whole));
}

function checkPadding(decl, tokens) {
  const prop = decl.prop.toLowerCase();
  if (prop !== "padding") {
    return [`padding は1つの書き方（padding: V H）だけにする（${prop} は使わない）`];
  }
  const parts = splitTopLevel(resolveTokens(decl.value, tokens));
  if (parts.length === 1 && parts[0] === "0") return [];
  if (parts.length !== 2) return [`padding は「上下 左右」の2つの値で書く（${decl.value}）`];
  const [vertical, horizontal] = parts.map(parseRem);
  if (vertical === null || horizontal === null) return [`padding は rem で書く（${decl.value}）`];
  if (horizontal !== vertical * 2) return [`padding の左右は上下の2倍にする（${decl.value}）`];
  return [];
}

const SPACING_PROP = /^(padding|margin|gap|row-gap|column-gap)(-.*)?$/;
/** 余白に書いてよい値の1つ分：0・auto、役割の変数（--space-*・--padding-*）、画面の外枠の変数（--page-*）、その負の値 */
const SPACING_PART =
  /^(0|auto|inherit|initial|unset|revert|var\(--(space|padding|page)-[\w-]+\)|calc\(var\(--(space|page)-[\w-]+\) \* -1\))$/;

/**
 * ⑦ 余白は、役割の変数で書く（数字を直接書かない）。どの大きさにするかを、意味で選ぶため。
 * @returns {string[]}
 */
export function checkSpacing(decl) {
  const prop = decl.prop.toLowerCase();
  if (!SPACING_PROP.test(prop)) return [];
  const parts = splitTopLevel(decl.value.trim());
  if (parts.every((part) => SPACING_PART.test(part))) return [];
  return [`余白は役割の変数（--space-*・--padding-*）か 0・auto で書く（${decl.value}）`];
}

function checkFontSize(decl, tokens) {
  const value = resolveTokens(decl.value.trim(), tokens).toLowerCase();
  if (["inherit", "initial", "unset", "revert"].includes(value)) return [];
  const selector = decl.parent?.selector || "";
  if (value === "100%" && /(^|,)\s*(html|:root)\s*($|,)/.test(selector)) return [];
  const match = /^(\d*\.?\d+)rem$/.exec(value);
  if (match && FONT_SIZES_REM.includes(Number(match[1]))) return [];
  return [`字の大きさは ${FONT_SIZES_REM.map((size) => `${size}rem`).join("・")} だけ（${decl.value}）`];
}

/**
 * CSS の文字列を確かめます。
 * @param {string} css
 * @returns {Array<{ line: number, prop: string, value: string, problem: string }>}
 */
export function checkCss(css, { tokens: extraTokens, spacing = false } = {}) {
  const violations = [];
  const root = postcss.parse(css);
  // デザインの基準（:root で決めた変数）。ほかのファイルで決めたものは extraTokens で渡す
  const tokens = new Map(extraTokens || []);
  root.walkDecls(/^--/, (decl) => {
    if (/^(:root|html)$/.test((decl.parent?.selector || "").trim())) tokens.set(decl.prop, decl.value.trim());
  });
  const report = (node, prop, value, problem) =>
    violations.push({ line: node.source?.start?.line ?? 0, prop, value, problem });

  root.walkAtRules((atRule) => {
    if (atRule.name === "media" || atRule.name === "container") {
      for (const problem of checkLengths("@media", atRule.params)) {
        if (!problem.includes("画面の大きさ")) report(atRule, `@${atRule.name}`, atRule.params, problem);
      }
    }
  });

  const paddingBySelector = collectPaddingBySelector(root);
  root.walkDecls((decl) => {
    if (decl.parent?.type === "atrule" && decl.parent.name === "font-face") return;
    const prop = decl.prop.toLowerCase();
    for (const problem of checkLengths(prop, decl.value)) report(decl, prop, decl.value, problem);
    if (prop.startsWith("padding")) {
      for (const problem of checkPadding(decl, tokens)) report(decl, prop, decl.value, problem);
    }
    if (prop === "font-size" || prop.startsWith("--font-size")) {
      for (const problem of checkFontSize(decl, tokens)) report(decl, prop, decl.value, problem);
    }
    if (spacing) {
      for (const problem of checkSpacing(decl)) report(decl, prop, decl.value, problem);
    }
    if (/^border(-[a-z]+)*-radius$/.test(prop)) {
      for (const problem of checkRadius(decl, paddingBySelector, tokens)) report(decl, prop, decl.value, problem);
    }
  });
  return violations;
}

/** HTML の <style> の中身を取り出します */
export function extractStyleBlocks(html) {
  return Array.from(html.matchAll(/<style>([\s\S]*?)<\/style>/g), (match) => match[1]).join("\n");
}

/** CSS の :root で決めた変数（デザインの基準）を取り出します */
export function collectTokens(css) {
  const tokens = new Map();
  postcss.parse(css).walkDecls(/^--/, (decl) => {
    if (/^(:root|html)$/.test((decl.parent?.selector || "").trim())) tokens.set(decl.prop, decl.value.trim());
  });
  return tokens;
}
