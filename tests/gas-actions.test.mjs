import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { GAS_ACTIONS } from "../scripts/shared/gas-actions.js";

test("画面が使う GAS の action と、code.gs の doPost の case が同じ", () => {
  const source = readFileSync(new URL("../code.gs", import.meta.url), "utf8");
  const switchBody = source.slice(source.indexOf("switch (action) {"), source.indexOf("default:", source.indexOf("switch (action) {")));
  const cases = [...switchBody.matchAll(/case "([A-Za-z]+)":/g)].map((match) => match[1]).sort();
  assert.deepEqual(cases, Object.values(GAS_ACTIONS).sort());
});
