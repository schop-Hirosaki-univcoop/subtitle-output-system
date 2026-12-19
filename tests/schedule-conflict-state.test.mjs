import { test } from "node:test";
import assert from "node:assert/strict";

import {
  conflictDescription,
  conflictChoices,
  groupPresence,
  CHOICE_FOLLOW,
  CHOICE_SWITCH,
  CHOICE_RELEASE
} from "../src/events/schedule-conflict-state.js";

test("競合：説明の文に、ディスプレイの日程・設定した人・自分の日程を入れる", () => {
  assert.equal(
    conflictDescription({ displayText: "1日目", selfText: "2日目", lockedBy: "山田" }),
    "ディスプレイは「1日目」（山田 さんが設定）を表示しています。あなたがテロップ操作に選んだ日程は「2日目」です。どうしますか？"
  );
  assert.equal(
    conflictDescription({ displayText: "1日目", selfText: "2日目" }),
    "ディスプレイは「1日目」を表示しています。あなたがテロップ操作に選んだ日程は「2日目」です。どうしますか？"
  );
});

test("競合：まだ描いていなければ、決まった説明の文を出す", () => {
  assert.match(conflictDescription({}), /日程が異なります。$/);
});

test("競合：選択肢は「合わせる」「切り替える」「やめる」の順", () => {
  const choices = conflictChoices({ displayText: "1日目", selfText: "2日目" });
  assert.deepEqual(choices.map((choice) => choice.value), [CHOICE_FOLLOW, CHOICE_SWITCH, CHOICE_RELEASE]);
  assert.equal(choices[0].title, "ディスプレイの日程「1日目」に合わせる");
  assert.equal(choices[1].title, "ディスプレイを「2日目」に切り替える");
});

test("競合：在席を日程ごとにまとめ、時間帯を添える", () => {
  const groups = groupPresence([
    { entryId: "e1", displayName: "山田", scheduleId: "s1", scheduleLabel: "1日目", scheduleRange: "10:00〜12:00", isSelf: true },
    { entryId: "e2", displayName: "", uid: "u2", scheduleId: "", scheduleLabel: "" },
    { entryId: "e3", displayName: "佐藤", scheduleId: "s1", scheduleLabel: "1日目" }
  ]);
  assert.deepEqual(groups, [
    {
      key: "s1",
      label: "1日目（10:00〜12:00）",
      members: [
        { key: "e1", name: "山田", isSelf: true },
        { key: "e3", name: "佐藤", isSelf: false }
      ]
    },
    { key: "(none)", label: "未選択", members: [{ key: "e2", name: "u2", isSelf: false }] }
  ]);
  assert.deepEqual(groupPresence(null), []);
});
