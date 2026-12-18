import { test } from "node:test";
import assert from "node:assert/strict";

import { displaySessionSignature } from "../scripts/operator/display-session-signature.js";

const session = (overrides = {}) => ({
  uid: "d1",
  sessionId: "s1",
  status: "active",
  eventId: "e1",
  scheduleId: "sch1",
  expiresAt: 1000,
  lastSeenAt: 900,
  ...overrides
});

test("期限と在席の記録だけが変わったときは、同じ署名になる", () => {
  const before = displaySessionSignature([{ uid: "d1", session: session() }], session());
  const after = displaySessionSignature(
    [{ uid: "d1", session: session({ expiresAt: 61000, lastSeenAt: 60000, presenceUpdatedAt: 60000, lastPresenceReason: "presence-update" }) }],
    session()
  );
  assert.equal(after, before);
});

test("割り当て・送出中の質問・セッションの数が変わったら、署名が変わる", () => {
  const base = displaySessionSignature([{ uid: "d1", session: session() }], session());
  const assigned = displaySessionSignature(
    [{ uid: "d1", session: session({ assignment: { eventId: "e1", scheduleId: "sch1" } }) }],
    session()
  );
  const showing = displaySessionSignature([{ uid: "d1", session: session({ nowShowing: { uid: "q1" } }) }], session());
  const two = displaySessionSignature(
    [{ uid: "d1", session: session() }, { uid: "d2", session: session({ uid: "d2" }) }],
    session()
  );
  assert.notEqual(assigned, base);
  assert.notEqual(showing, base);
  assert.notEqual(two, base);
});

test("並び順や項目の順が違っても、同じ中身なら同じ署名になる", () => {
  const a = displaySessionSignature(
    [{ uid: "d2", session: { uid: "d2", status: "active" } }, { uid: "d1", session: { status: "active", uid: "d1" } }],
    { uid: "d1" }
  );
  const b = displaySessionSignature(
    [{ uid: "d1", session: { uid: "d1", status: "active" } }, { uid: "d2", session: { status: "active", uid: "d2" } }],
    { uid: "d1" }
  );
  assert.equal(a, b);
});
