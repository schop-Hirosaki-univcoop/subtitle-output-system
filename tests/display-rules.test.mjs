// ディスプレイの決まり（docs/standards/display-rules.md）のうち、テストで確かめられるもの
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const postcss = require("postcss");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const html = read("display.html");
const html2 = read("display2.html");
const css = read("display.css") + "\n" + read("display2.css");
const root = postcss.parse(css);

test("長さは画面の幅（vw）と字の大きさ（em）で書き、px と rem を使わない", () => {
  const found = [];
  const check = (where, value) => {
    for (const m of String(value).matchAll(/(-?\d*\.?\d+)(px|rem)\b/g)) found.push(`${where}: ${m[0]}`);
  };
  root.walkDecls((decl) => check(decl.prop, decl.value));
  root.walkAtRules((atRule) => {
    if (atRule.name !== "font-face") check(`@${atRule.name}`, atRule.params);
  });
  assert.deepEqual(found, []);
});

test("書体は源暎ゴシックだけを読み込む", () => {
  const sources = [];
  root.walkAtRules("font-face", (atRule) => {
    atRule.walkDecls("src", (decl) => sources.push(decl.value));
  });
  assert.ok(sources.length > 0);
  for (const src of sources) assert.match(src, /assets\/fonts\/genei-gothic\//);
  const preloads = [...html.matchAll(/<link rel="preload" as="font" href="([^"]+)"/g)].map((m) => m[1]);
  for (const href of preloads) assert.match(href, /^assets\/fonts\/genei-gothic\//);
});

test("セーフエリアは画面の 95%（左右 2.5vw、上下は 16:9 に合わせる）", () => {
  let padX = "";
  let padY = "";
  root.walkDecls("--pad-x", (decl) => { padX = decl.value.trim(); });
  root.walkDecls("--pad-y", (decl) => { padY = decl.value.trim(); });
  assert.equal(padX, "2.5vw");
  assert.equal(padY.replace(/\s+/g, ""), "calc(var(--pad-x)*(1080/1920))");
});

test("display2.html は display.html と同じマークアップで、display2.css を足し、質問の箱を大きくする印（data-layout=\"large\"）を付ける", () => {
  const body = (text) => text.slice(text.indexOf("<body>"));
  const strip = (text) => body(text).replace(' data-layout="large"', "");
  assert.equal(strip(html2), body(html));
  assert.match(html2, /<div id="telop-canvas" data-layout="large">/);
  for (const page of [html, html2]) assert.match(page, /<link rel="stylesheet" href="display\.css">/);
  assert.match(html2, /<link rel="stylesheet" href="display2\.css">/);
  assert.doesNotMatch(html, /display2\.css|<style/);
});

test("display2 の背景は body ではなく #telop-canvas に塗る（OBS のブラウザソースは body の背景を透明にするため）", () => {
  const css2 = postcss.parse(read("display2.css"));
  const painted = [];
  css2.walkDecls(/^background/, (decl) => painted.push(decl.parent.selector));
  assert.ok(painted.includes("#telop-canvas"));
  assert.ok(!painted.some((selector) => /\b(html|body)\b/.test(selector)));
});
