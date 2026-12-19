import { test } from "node:test";
import assert from "node:assert/strict";

import { describeCatalogMeta } from "../src/events/faculties-state.js";

test("describeCatalogMeta は、最終更新の日時と更新した人を並べる", () => {
  const at = new Date(2026, 11, 19, 10, 5).getTime();
  assert.equal(describeCatalogMeta({ updatedAt: at, updatedByName: "山田" }), "最終更新: 2026-12-19T10:05 ／ 更新者: 山田");
  assert.equal(describeCatalogMeta({ updatedByUid: "u1" }), "更新者: u1");
  assert.equal(describeCatalogMeta(null), "");
});
