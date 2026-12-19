import { test } from "node:test";
import assert from "node:assert/strict";

import { isLiveDisplaySession, liveDisplaySessions } from "../scripts/operator/display-sessions.js";

test("ディスプレイのセッション：active で期限が来ていないものだけが有効", () => {
  const now = 1_000_000;
  assert.equal(isLiveDisplaySession({ status: "active", expiresAt: now + 1 }, now), true);
  // 閉じたディスプレイのセッションは、期限切れで残る
  assert.equal(isLiveDisplaySession({ status: "active", expiresAt: now }, now), false);
  assert.equal(isLiveDisplaySession({ status: "ended", expiresAt: now + 1000 }, now), false);
  assert.equal(isLiveDisplaySession(null, now), false);
  assert.deepEqual(
    liveDisplaySessions([{ uid: "a", status: "active", expiresAt: now + 5 }, { uid: "b", status: "active", expiresAt: now - 5 }], now).map((s) => s.uid),
    ["a"]
  );
  assert.deepEqual(liveDisplaySessions(null, now), []);
});
