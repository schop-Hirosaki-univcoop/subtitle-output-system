import { test } from "node:test";
import assert from "node:assert/strict";

import { DISPLAY_ASSET, displayAssetStatusFrom, isDisplayAssetMissing } from "../scripts/operator/display-asset.js";

test("display.html の確かめ：結果を1つの状態にし、無いと分かったときだけ「無い」とする", () => {
  assert.equal(displayAssetStatusFrom(true), DISPLAY_ASSET.AVAILABLE);
  assert.equal(displayAssetStatusFrom(false), DISPLAY_ASSET.MISSING);
  assert.equal(displayAssetStatusFrom(null), DISPLAY_ASSET.UNKNOWN);
  assert.equal(isDisplayAssetMissing(DISPLAY_ASSET.MISSING), true);
  for (const status of [DISPLAY_ASSET.UNCHECKED, DISPLAY_ASSET.CHECKING, DISPLAY_ASSET.AVAILABLE, DISPLAY_ASSET.UNKNOWN]) {
    assert.equal(isDisplayAssetMissing(status), false);
  }
});
