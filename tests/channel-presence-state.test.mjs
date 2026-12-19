import { test } from "node:test";
import assert from "node:assert/strict";

import { buildChannelPresenceGroups } from "../src/operator/channel-presence-state.js";

const options = (presence, extra = {}) => ({
  presence: new Map(presence),
  eventId: "evt",
  deriveKey: (eventId, value) => (value.scheduleId ? `${eventId}::${value.scheduleId}` : `${eventId}::`),
  resolveLabel: (key, label, scheduleId) => label || scheduleId,
  ...extra
});

test("在席：日程ごとにまとめ、日程の名前の順に並べる。自分の日程は active", () => {
  const groups = buildChannelPresenceGroups(
    options(
      [
        ["p1", { eventId: "evt", scheduleId: "s2", scheduleLabel: "2日目", uid: "u1", displayName: "山田" }],
        ["p2", { eventId: "evt", scheduleId: "s1", scheduleLabel: "1日目", uid: "u2", email: "b@example.com" }],
        ["p3", { eventId: "evt", scheduleId: "s2", scheduleLabel: "2日目", uid: "u3" }]
      ],
      { selfUid: "u1", currentKey: "evt::s2" }
    )
  );
  assert.deepEqual(groups, [
    { key: "evt::s1", label: "1日目", active: false, members: [{ key: "p2", name: "b@example.com", isSelf: false }] },
    {
      key: "evt::s2",
      label: "2日目",
      active: true,
      members: [
        { key: "p1", name: "山田", isSelf: true },
        { key: "p3", name: "u3", isSelf: false }
      ]
    }
  ]);
});

test("在席：別のイベントの在席は除く。自分の在席の entryId でも「自分」にする", () => {
  const groups = buildChannelPresenceGroups(
    options(
      [
        ["mine", { eventId: "evt", scheduleId: "s1", scheduleLabel: "1日目" }],
        ["other", { eventId: "evt2", scheduleId: "s1", scheduleLabel: "1日目", uid: "u9" }],
        ["empty", null]
      ],
      { selfSessionId: "mine" }
    )
  );
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].members, [{ key: "mine", name: "mine", isSelf: true }]);
});

test("在席：日程を選んでいなければ「未選択」。イベントが無ければ空", () => {
  assert.equal(buildChannelPresenceGroups(options([["p", { eventId: "evt", uid: "u" }]]))[0].label, "未選択");
  assert.deepEqual(buildChannelPresenceGroups(options([["p", { uid: "u" }]], { eventId: "" })), []);
  assert.deepEqual(buildChannelPresenceGroups(options([], { presence: null })), []);
});
