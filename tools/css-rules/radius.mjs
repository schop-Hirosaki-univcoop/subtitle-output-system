// radius.mjs: 角丸を、その要素の padding から決めます（CSS のルール ⑥）。
//
// 角丸 = padding の小さい方（上下）の 1/2。丸い形（--radius-pill・50%）はそのまま。
// padding が 0 の要素は角丸も 0（中身が端に接するので、丸めると中身が欠ける）。
import postcss from "postcss";

/** padding の基準と、それに合う角丸の基準 */
export const RADIUS_TOKEN_BY_PADDING = {
  "--padding-tag": "--radius-tag",
  "--padding-chip": "--radius-chip",
  "--padding-control": "--radius-control",
  "--padding-surface": "--radius-surface",
  "--padding-page": "--radius-page"
};

const resolve = (value, tokens) => {
  let previous;
  let text = value;
  do {
    previous = text;
    text = text.replace(/var\((--[\w-]+)\)/g, (whole, name) => (tokens.has(name) ? tokens.get(name) : whole));
  } while (previous !== text);
  return text.trim();
};

const toRem = (part) => (part === "0" ? 0 : /^(-?\d*\.?\d+)rem$/.test(part) ? Number(part.slice(0, -3)) : null);

/** 丸い形（ルールの外）か。--radius-pill・64rem 以上・50% */
export function isRoundShape(value, tokens) {
  if (/var\(--radius-pill\)|50%/.test(value)) return true;
  const resolved = resolve(value, tokens);
  return resolved.split(/\s+/).some((part) => (toRem(part) ?? 0) >= 64);
}

/** その規則（と、ファイルの中の同じセレクター）で付けた padding を集めます */
export function collectPaddingBySelector(root) {
  const map = new Map();
  const add = (rule, value) => {
    for (const selector of (rule.selector || "").split(",")) map.set(selector.trim(), value);
  };
  // @media の中のものより、ふだんの規則を優先する
  root.walkDecls("padding", (decl) => {
    if (decl.parent?.parent?.type === "atrule") add(decl.parent, decl.value);
  });
  root.walkDecls("padding", (decl) => {
    if (decl.parent?.parent?.type !== "atrule") add(decl.parent, decl.value);
  });
  return map;
}

export function findPadding(rule, paddingBySelector) {
  // 同じ規則の中（@media の中など）で padding を付けていれば、それを使う
  const own = (rule?.nodes || []).filter((node) => node.type === "decl" && node.prop === "padding").pop();
  if (own) return own.value;
  for (const selector of (rule.selector || "").split(",")) {
    const value = paddingBySelector.get(selector.trim());
    if (value) return value;
  }
  return null;
}

/**
 * padding から、あるべき角丸の値を決めます。
 * @returns {{ value: string, rem: number } | null}
 */
export function radiusForPadding(padding, tokens) {
  const token = /^var\((--padding-[\w-]+)\)$/.exec(padding.trim());
  const resolved = resolve(padding, tokens);
  const parts = resolved.split(/\s+/).map(toRem);
  if (parts.some((part) => part === null)) return null;
  const rem = Math.min(...parts) / 2;
  if (token && RADIUS_TOKEN_BY_PADDING[token[1]]) return { value: `var(${RADIUS_TOKEN_BY_PADDING[token[1]]})`, rem };
  if (rem === 0) return { value: "0", rem };
  const named = Object.entries(RADIUS_TOKEN_BY_PADDING).find(([padToken]) => {
    const padValue = tokens.get(padToken);
    return padValue && Math.min(...resolve(padValue, tokens).split(/\s+/).map(toRem)) / 2 === rem;
  });
  return { value: named ? `var(${named[1]})` : `${rem}rem`, rem };
}

/**
 * 角丸がルールに合っているかを確かめます。padding の分からない要素は確かめない。
 * 角をいくつか小さくした形（吹き出しのしっぽ）は、いちばん大きい角があるべき値なら良い。
 */
export function checkRadius(decl, paddingBySelector, tokens) {
  const value = decl.value.trim();
  if (["inherit", "0", "initial", "unset"].includes(value) || isRoundShape(value, tokens)) return [];
  const padding = findPadding(decl.parent, paddingBySelector);
  if (!padding) return [];
  const want = radiusForPadding(padding, tokens);
  if (!want) return [];
  const parts = resolve(value, tokens).split(/\s+/).map(toRem);
  if (parts.some((part) => part === null) || Math.max(...parts) !== want.rem) {
    return [`角丸は padding（${padding}）の小さい方の 1/2 にする（${want.value}）`];
  }
  return [];
}
