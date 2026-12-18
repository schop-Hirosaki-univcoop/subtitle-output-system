// convert.mjs: CSS を、rules.mjs のルールに合うように書き換えます（ルールを入れたときに1回使ったもの）。
// 使い方: node tools/css-rules/convert.mjs <ファイル>...（.css か、<style> を含む .html）
//
// - px は rem（16px = 1rem）に直してから、いちばん近い 2 のべき乗にそろえる（対数で近いもの）
// - 余白・字・角丸などの、画面の大きさで変わる値（clamp(…vw…) など）は、幅 1440px・高さ 900px の画面での値にする
// - 字の大きさは 12・14・16・18・20・24px のいちばん近いものにする
// - padding は1つの書き方にまとめ、左右を上下の2倍にする
// 書き換えたあとは、見た目を確かめて必要なら手で直す。
import fs from "node:fs";
import postcss from "postcss";
import { FONT_SIZES_REM, VIEWPORT_UNITS } from "./rules.mjs";

const ROOT_PX = 16;
const VIEWPORT = { width: 1440, height: 900 };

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

export function snapPow2(rem) {
  if (rem === 0) return 0;
  const sign = Math.sign(rem);
  return sign * 2 ** Math.round(Math.log2(Math.abs(rem)));
}

// 2 のべき乗は10進でも割り切れるので、丸めずにそのまま書く
const formatRem = (rem) => (rem === 0 ? "0" : `${rem}rem`);
const formatEm = (em) => (em === 0 ? "0" : `${em}em`);

// --- 値を px に評価する（clamp・min・max・calc・var） ---------------------------

function tokenize(text) {
  const tokens = [];
  const re = /\s*(-?\d*\.?\d+(?:e-?\d+)?)([a-z%]*)|\s*([a-z-]+\()|\s*(--[\w-]+)|\s*([(),+*/-])/giy;
  let match;
  let index = 0;
  while (index < text.length) {
    re.lastIndex = index;
    match = re.exec(text);
    if (!match) {
      if (/\s/.test(text[index])) {
        index += 1;
        continue;
      }
      return null;
    }
    index = re.lastIndex;
    if (match[1] !== undefined) tokens.push({ type: "num", value: Number(match[1]), unit: match[2].toLowerCase() });
    else if (match[3]) tokens.push({ type: "fn", name: match[3].slice(0, -1).toLowerCase() });
    else if (match[4]) tokens.push({ type: "var", name: match[4] });
    else tokens.push({ type: "op", value: match[5] });
  }
  return tokens;
}

function toPx(number, unit, context) {
  switch (unit) {
    case "":
      return number === 0 ? 0 : number;
    case "px":
      return number;
    case "rem":
    case "em":
      return number * ROOT_PX;
    case "%":
      return context.percentBase !== undefined ? (number / 100) * context.percentBase : NaN;
    case "vw":
    case "dvw":
    case "svw":
    case "lvw":
    case "vi":
      return (number / 100) * VIEWPORT.width;
    case "vh":
    case "dvh":
    case "svh":
    case "lvh":
    case "vb":
      return (number / 100) * VIEWPORT.height;
    case "vmin":
      return (number / 100) * Math.min(VIEWPORT.width, VIEWPORT.height);
    case "vmax":
      return (number / 100) * Math.max(VIEWPORT.width, VIEWPORT.height);
    default:
      return NaN;
  }
}

/** 式を px に評価します（評価できなければ NaN） */
export function evaluatePx(text, context = {}) {
  const tokens = tokenize(text.trim());
  if (!tokens) return NaN;
  let position = 0;
  const peek = () => tokens[position];
  const next = () => tokens[position++];

  function parseArgs() {
    const args = [];
    if (peek()?.type === "op" && peek().value === ")") {
      next();
      return args;
    }
    for (;;) {
      args.push(parseSum());
      const token = next();
      if (!token) return args;
      if (token.type === "op" && token.value === ",") continue;
      if (token.type === "op" && token.value === ")") return args;
      return [NaN];
    }
  }

  function parsePrimary() {
    const token = next();
    if (!token) return NaN;
    if (token.type === "num") return toPx(token.value, token.unit, context);
    if (token.type === "op" && token.value === "(") {
      const value = parseSum();
      next();
      return value;
    }
    if (token.type === "op" && token.value === "-") return -parsePrimary();
    if (token.type === "fn") {
      if (token.name === "var") {
        const nameToken = next();
        let fallback = NaN;
        if (peek()?.type === "op" && peek().value === ",") {
          next();
          fallback = parseSum();
        }
        next();
        const resolved = context.vars?.get(nameToken?.name);
        if (resolved === undefined) return fallback;
        return evaluatePx(resolved, { ...context, depth: (context.depth || 0) + 1 });
      }
      const args = parseArgs();
      if (token.name === "calc") return args[0];
      if (token.name === "min") return Math.min(...args);
      if (token.name === "max") return Math.max(...args);
      if (token.name === "clamp") return Math.min(Math.max(args[0], args[1]), args[2]);
      if (token.name === "env") return args.length > 1 ? args[args.length - 1] : 0;
      return NaN;
    }
    if (token.type === "var") return NaN;
    return NaN;
  }

  function parseProduct() {
    let value = parsePrimary();
    while (peek()?.type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = next().value;
      const right = parsePrimary();
      value = op === "*" ? value * right : value / right;
    }
    return value;
  }

  function parseSum() {
    let value = parseProduct();
    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      const right = parseProduct();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  if ((context.depth || 0) > 8) return NaN;
  const result = parseSum();
  return position === tokens.length ? result : NaN;
}

// --- 書き換え -------------------------------------------------------------

function splitTopLevel(value, separator = /\s/) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of value.trim()) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (separator.test(char) && depth === 0) {
      if (current) parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** 値の中の px・rem・em の数字を、2 のべき乗の rem・em にそろえます */
function snapLiterals(value, { emToRem = false } = {}) {
  return value.replace(/(url\([^)]*\)|"[^"]*"|'[^']*')|(-?\d*\.?\d+(?:e-?\d+)?)(px|rem|em)\b/gi, (whole, skip, number, unit) => {
    if (skip) return skip;
    const n = Number(number);
    const lower = unit.toLowerCase();
    if (lower === "em" && !emToRem) return formatEm(snapPow2(n));
    const rem = lower === "px" ? n / ROOT_PX : n;
    return formatRem(snapPow2(rem));
  });
}

const hasViewportUnit = (value) => new RegExp(`\\d(${VIEWPORT_UNITS.join("|")})\\b`, "i").test(value);

/** 画面の大きさで変わる関数（clamp など）や var を、決まった rem に置き換えます */
function fixFluidParts(value, context) {
  return splitTopLevel(value, /[\s,]/).length === 0
    ? value
    : value.replace(/(?:clamp|min|max|calc)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|var\(--[\w-]+(?:,[^()]*)?\)/gi, (part) => {
        const resolved = part.startsWith("var(") ? context.vars.get(part.slice(4).split(/[,)]/)[0].trim()) : part;
        if (resolved === undefined) return part;
        if (!part.startsWith("var(") && !hasViewportUnit(part)) return part;
        if (part.startsWith("var(") && !hasViewportUnit(resolved) && !/clamp|min\(|max\(|calc\(/i.test(resolved)) return part;
        const px = evaluatePx(part, context);
        return Number.isFinite(px) ? formatRem(snapPow2(px / ROOT_PX)) : part;
      })
      .replace(new RegExp(`(-?\\d*\\.?\\d+)(${VIEWPORT_UNITS.join("|")})\\b`, "gi"), (whole, number, unit) => {
        const px = toPx(Number(number), unit.toLowerCase(), context);
        return Number.isFinite(px) ? formatRem(snapPow2(px / ROOT_PX)) : whole;
      });
}

const floorPow2 = (rem) => (rem <= 0 ? rem : 2 ** Math.floor(Math.log2(rem)));
const ceilPow2 = (rem) => (rem <= 0 ? rem : 2 ** Math.ceil(Math.log2(rem)));

/** px・rem の1つの値を rem の数にします（違うものは null） */
function literalRem(text) {
  const match = /^\s*(-?\d*\.?\d+)(px|rem)\s*$/i.exec(text);
  if (!match) return null;
  return match[2].toLowerCase() === "px" ? Number(match[1]) / ROOT_PX : Number(match[1]);
}

/**
 * レイアウトの clamp(最小, 推奨, 最大) は、最小を切り下げ・最大を切り上げて 2 のべき乗にする
 * （近い方にそろえると、最小と最大が同じになって画面幅で変わらなくなることがあるため）
 */
function keepClampRange(value) {
  return value.replace(/clamp\(([^(),]+),((?:[^()]|\([^()]*\))+),([^(),]+)\)/gi, (whole, min, preferred, max) => {
    const minRem = literalRem(min);
    const maxRem = literalRem(max);
    if (minRem === null || maxRem === null) return whole;
    return `clamp(${formatRem(floorPow2(minRem))},${preferred},${formatRem(ceilPow2(maxRem))})`;
  });
}

function nearestFontRem(px) {
  const rem = px / ROOT_PX;
  return FONT_SIZES_REM.reduce((best, size) => (Math.abs(size - rem) < Math.abs(best - rem) ? size : best));
}

function convertFontSize(decl, context) {
  const value = decl.value.trim();
  if (/^(inherit|initial|unset|revert|inherit !important)$/i.test(value)) return;
  if (value === "100%" && /(^|,)\s*(html|:root)\s*($|,)/.test(decl.parent?.selector || "")) return;
  const important = /!important/i.test(value);
  const px = evaluatePx(value.replace(/!important/i, ""), { ...context, percentBase: ROOT_PX });
  if (!Number.isFinite(px)) {
    console.warn(`字の大きさを評価できない: ${decl.parent?.selector} { font-size: ${value} }`);
    return;
  }
  decl.value = `${formatRem(nearestFontRem(px))}${important ? " !important" : ""}`;
}

/** 1つのルールの padding を「V 2V」の1つにまとめます */
function localContext(rule, context) {
  const local = new Map(context.vars);
  rule.each?.((node) => {
    if (node.type === "decl" && node.prop.startsWith("--")) local.set(node.prop, node.value);
  });
  return { ...context, vars: local };
}

function convertPadding(rule, outerContext) {
  const context = localContext(rule, outerContext);
  const decls = rule.nodes.filter((node) => node.type === "decl" && /^padding/.test(node.prop.toLowerCase()));
  if (!decls.length) return;
  const sides = { top: null, right: null, bottom: null, left: null };
  let important = false;
  for (const decl of decls) {
    important = important || /!important/i.test(decl.value);
    const raw = decl.value.replace(/!important/i, "").trim();
    const values = splitTopLevel(raw).map((part) => evaluatePx(part, { ...context, percentBase: undefined }));
    const prop = decl.prop.toLowerCase();
    const set = (side, v) => {
      sides[side] = v;
    };
    if (prop === "padding") {
      const [t, r = t, b = t, l = r] = values;
      set("top", t);
      set("right", r);
      set("bottom", b);
      set("left", l);
    } else if (prop === "padding-block") {
      set("top", values[0]);
      set("bottom", values[1] ?? values[0]);
    } else if (prop === "padding-inline") {
      set("left", values[0]);
      set("right", values[1] ?? values[0]);
    } else if (prop === "padding-top" || prop === "padding-block-start") set("top", values[0]);
    else if (prop === "padding-bottom" || prop === "padding-block-end") set("bottom", values[0]);
    else if (prop === "padding-left" || prop === "padding-inline-start") set("left", values[0]);
    else if (prop === "padding-right" || prop === "padding-inline-end") set("right", values[0]);
  }
  const num = (v) => (Number.isFinite(v) ? v : 0);
  // 上下が違うときは小さい方を基準にする（大きい方は、フッターの逃げなど別の役割のことが多いので、あとで手で直す）
  const verticals = [num(sides.top), num(sides.bottom)].filter((value) => value > 0);
  const vertical = verticals.length ? Math.min(...verticals) : 0;
  const horizontal = (num(sides.left) + num(sides.right)) / 2;
  // V と 2V が、元の上下・左右の両方にいちばん近くなる V（対数で最小二乗）: V = √(上下 × 左右 ÷ 2)
  const base = vertical > 0 && horizontal > 0 ? Math.sqrt((vertical * horizontal) / 2) : vertical > 0 ? vertical : horizontal / 2;
  const v = base > 0 ? snapPow2(base / ROOT_PX) : 0;
  const [top, bottom] = [num(sides.top), num(sides.bottom)];
  if (Math.max(top, bottom) > 2 * Math.max(Math.min(top, bottom), 1)) {
    console.warn(`padding の上下が大きく違う（上 ${top}px・下 ${bottom}px）: ${rule.selector}`);
  }
  const unresolved = Object.values(sides).some((side) => side !== null && !Number.isFinite(side));
  if (unresolved) {
    console.warn(`padding を評価できない: ${rule.selector} { ${decls.map((d) => `${d.prop}: ${d.value}`).join("; ")} }`);
  }
  const value = v === 0 ? "0" : `${formatRem(v)} ${formatRem(v * 2)}`;
  decls[0].prop = "padding";
  decls[0].value = `${value}${important ? " !important" : ""}`;
  decls.slice(1).forEach((decl) => decl.remove());
}

function collectVars(roots) {
  // 同じ名前が何か所かで決められているときは、:root・html・body のものを使う（ルールの中で決めたものは localContext で優先する）
  const vars = new Map();
  const isGlobal = (decl) => /^(:root|html|body)(\s*,|$)/.test(decl.parent?.selector || "");
  for (const root of roots) {
    root.walkDecls(/^--/, (decl) => {
      if (!vars.has(decl.prop) || isGlobal(decl)) vars.set(decl.prop, decl.value);
    });
  }
  return vars;
}

export function convertRoot(root, vars) {
  const context = { vars };
  root.walkAtRules((atRule) => {
    if (atRule.name === "media" || atRule.name === "container") {
      atRule.params = atRule.params.replace(/(-?\d*\.?\d+)(px|rem|em)\b/gi, (whole, number, unit) => {
        const em = unit.toLowerCase() === "px" ? Number(number) / ROOT_PX : Number(number);
        return formatEm(snapPow2(em));
      });
    }
  });
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && rule.parent.name === "keyframes") {
      // keyframes の中も同じ
    }
    convertPadding(rule, context);
  });
  root.walkDecls((decl) => {
    if (decl.parent?.type === "atrule" && decl.parent.name === "font-face") return;
    const prop = decl.prop.toLowerCase();
    const ruleContext = decl.parent?.type === "rule" ? localContext(decl.parent, context) : context;
    if (prop === "font-size") {
      convertFontSize(decl, ruleContext);
      return;
    }
    if (prop === "padding") return;
    let value = decl.value;
    if (!LAYOUT_PROPS.has(prop) && !prop.startsWith("--")) {
      value = fixFluidParts(value, ruleContext);
    }
    if (LAYOUT_PROPS.has(prop) || prop.startsWith("--")) {
      value = keepClampRange(value);
      // 最小は切り下げ、最大は切り上げる（近い方にすると、最小が大きくなって幅がはみ出すことがあるため）
      value = value.replace(/minmax\(\s*(-?\d*\.?\d+(?:px|rem))\s*,/gi, (whole, min) => `minmax(${formatRem(floorPow2(literalRem(min)))},`);
      if (/^min-/.test(prop)) value = value.replace(/^\s*(\d*\.?\d+(?:px|rem))\s*$/i, (whole, v) => formatRem(floorPow2(literalRem(v))));
      if (/^max-/.test(prop)) value = value.replace(/^\s*(\d*\.?\d+(?:px|rem))\s*$/i, (whole, v) => formatRem(ceilPow2(literalRem(v))));
    }
    value = snapLiterals(value);
    value = value.replace(/\b0(?:rem|em)\b/g, "0");
    decl.value = value;
  });
}

function main(files) {
  const sources = files.map((file) => {
    const text = fs.readFileSync(file, "utf8");
    if (file.endsWith(".html")) {
      const blocks = [];
      text.replace(/<style>([\s\S]*?)<\/style>/g, (whole, css) => blocks.push(css));
      return { file, text, roots: blocks.map((css) => postcss.parse(css)) };
    }
    return { file, text, roots: [postcss.parse(text)] };
  });
  const vars = collectVars(sources.flatMap((source) => source.roots));
  for (const source of sources) {
    source.roots.forEach((root) => convertRoot(root, vars));
    if (source.file.endsWith(".html")) {
      let index = 0;
      const out = source.text.replace(/<style>([\s\S]*?)<\/style>/g, () => `<style>${source.roots[index++].toString()}</style>`);
      fs.writeFileSync(source.file, out);
    } else {
      fs.writeFileSync(source.file, source.roots[0].toString());
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
