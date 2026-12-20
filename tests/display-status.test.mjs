import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DISPLAY_ASSET,
  displayAssetStatusFrom,
  isDisplayAssetMissing,
  isLiveDisplaySession,
  liveDisplaySessions,
  collectLiveSessions,
  displaySessionSignature,
  normalizeDisplayPresence,
  isDisplayPresenceStale,
  hasDisplayConnection,
  DISPLAY_PRESENCE_STALE_THRESHOLD_MS,
  hasUnapprovedLiveSession
} from "../src/lib/display-status.js";

test("display.html の確かめ：結果を1つの状態にし、無いと分かったときだけ「無い」とする", () => {
  assert.equal(displayAssetStatusFrom(true), DISPLAY_ASSET.AVAILABLE);
  assert.equal(displayAssetStatusFrom(false), DISPLAY_ASSET.MISSING);
  assert.equal(displayAssetStatusFrom(null), DISPLAY_ASSET.UNKNOWN);
  assert.equal(isDisplayAssetMissing(DISPLAY_ASSET.MISSING), true);
  for (const status of [DISPLAY_ASSET.UNCHECKED, DISPLAY_ASSET.CHECKING, DISPLAY_ASSET.AVAILABLE, DISPLAY_ASSET.UNKNOWN]) {
    assert.equal(isDisplayAssetMissing(status), false);
  }
});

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

test("ディスプレイ：代表のセッションは、日程の割り当てがあるものを先にする", () => {
  const now = 1_000;
  const { activeSessions, representative } = collectLiveSessions(
    {
      a: { uid: "a", status: "active", expiresAt: now + 10 },
      b: { uid: "b", status: "active", expiresAt: now + 10, assignment: { eventId: "e1", scheduleId: "s1" } },
      c: { uid: "c", status: "active", expiresAt: now - 1 }
    },
    now
  );
  assert.deepEqual(activeSessions.map(({ uid }) => uid), ["a", "b"]);
  assert.equal(representative.uid, "b");
  assert.deepEqual(collectLiveSessions(null, now), { activeSessions: [], representative: null });
});

test("ディスプレイ：在席は、使うときの時刻で古いかを決める", () => {
  const entries = normalizeDisplayPresence({
    d1: { sessionId: "s1", eventId: "e1", lastSeenAt: 100, clientTimestamp: 150 },
    d2: { sessionId: "s2", channelEventId: "e2", lastSeenAt: 300 },
    d3: { eventId: "e1", lastSeenAt: 500 }
  });
  // sessionId の無いものは除き、新しい順
  assert.deepEqual(entries.map((entry) => [entry.uid, entry.eventId, entry.seenAt]), [["d2", "e2", 300], ["d1", "e1", 150]]);
  assert.equal(isDisplayPresenceStale(entries[1], 150 + DISPLAY_PRESENCE_STALE_THRESHOLD_MS), false);
  assert.equal(isDisplayPresenceStale(entries[1], 151 + DISPLAY_PRESENCE_STALE_THRESHOLD_MS), true);
  assert.equal(isDisplayPresenceStale({ seenAt: 0 }, 0), true);
});

test("ディスプレイ：選んでいるイベントとつながっているか", () => {
  const now = 10_000;
  const live = (eventId, extra = {}) => ({ status: "active", expiresAt: now + 1, eventId, ...extra });
  assert.equal(hasDisplayConnection({ sessions: [live("e1")], presence: [], activeEventId: "e1", now }), true);
  assert.equal(hasDisplayConnection({ sessions: [live("e2")], presence: [], activeEventId: "e1", now }), false);
  // 割り当てのイベントが合えばよい
  assert.equal(hasDisplayConnection({ sessions: [live("e2", { assignment: { eventId: "e1" } })], presence: [], activeEventId: "e1", now }), true);
  // 期限の切れたセッションは数えない（B23）
  assert.equal(hasDisplayConnection({ sessions: [{ status: "active", expiresAt: now, eventId: "e1" }], presence: [], activeEventId: "e1", now }), false);
  // 在席は、新しいものだけ。届いたあとで時間がたって古くなったものも数えない
  const presence = [{ uid: "d1", eventId: "e1", seenAt: now - 1000 }];
  assert.equal(hasDisplayConnection({ sessions: [], presence, activeEventId: "e1", now }), true);
  assert.equal(hasDisplayConnection({ sessions: [], presence, activeEventId: "e1", now: now + DISPLAY_PRESENCE_STALE_THRESHOLD_MS }), false);
  assert.equal(hasDisplayConnection({ sessions: [], presence, activeEventId: "e2", now }), false);
  // イベントを選んでいないときは、どれでもよい
  assert.equal(hasDisplayConnection({ sessions: [], presence, activeEventId: "", now }), true);
});

test("ディスプレイ：日程の割り当てを持たない有効なセッション（あとからつないだもの）を見つける", () => {
  const now = 1_000_000;
  const live = { status: "active", expiresAt: now + 60_000 };
  const key = "evt::s1";
  const approved = { ...live, uid: "a", assignment: { eventId: "evt", scheduleId: "s1" } };
  const late = { ...live, uid: "b" };
  const other = { ...live, uid: "c", assignment: { eventId: "evt", scheduleId: "s2" } };
  const expired = { status: "active", expiresAt: now - 1, uid: "d" };
  assert.equal(hasUnapprovedLiveSession([approved], key, now), false);
  assert.equal(hasUnapprovedLiveSession([approved, late], key, now), true);
  assert.equal(hasUnapprovedLiveSession([approved, other], key, now), true);
  // 期限切れのセッションは数えない
  assert.equal(hasUnapprovedLiveSession([approved, expired], key, now), false);
  assert.equal(hasUnapprovedLiveSession([late], "", now), false);
});
