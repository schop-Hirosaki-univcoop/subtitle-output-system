import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { scaleFilterValue, FILTER_BASE_WIDTH } from "../scripts/display/filter-scale.js";

test("1920 の画面では、決めた値のまま", () => {
  assert.equal(scaleFilterValue(12, FILTER_BASE_WIDTH), 12);
});

test("画面の幅に合わせて、同じ割合で小さく・大きくする", () => {
  assert.equal(scaleFilterValue(12, 1280), 8);
  assert.equal(scaleFilterValue(9.6, 960), 4.8);
  assert.equal(scaleFilterValue(3, 3840), 6);
});

test("幅が測れないときは、決めた値のまま", () => {
  assert.equal(scaleFilterValue(5, 0), 5);
});

test("display.html のフィルターのぼかしには、すべて 1920 基準の値（data-base）がある", () => {
  const html = readFileSync(new URL("../display.html", import.meta.url), "utf8");
  const blurs = [...html.matchAll(/<feGaussianBlur\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(blurs.length > 0);
  for (const tag of blurs) {
    const value = tag.match(/stdDeviation="([^"]+)"/)?.[1];
    const base = tag.match(/data-base="([^"]+)"/)?.[1];
    assert.ok(base, `data-base が無い: ${tag}`);
    assert.equal(value, base, `初めの値と data-base が違う: ${tag}`);
  }
});
