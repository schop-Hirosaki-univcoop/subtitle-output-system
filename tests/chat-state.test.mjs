import { test } from "node:test";
import assert from "node:assert/strict";

import { buildChatItems, chatStatusLabel, replyExcerpt, canSendChat, countLabel, countUnreadMessages, REPLY_PREVIEW_LIMIT } from "../src/events/chat-state.js";

const at = (day, hour) => new Date(2026, 11, day, hour, 5).getTime();
const message = (id, uid, timestamp, extra = {}) => ({ id, uid, displayName: `名前${id}`, email: "", message: `本文${id}`, timestamp, replyTo: null, ...extra });

test("チャット：日付が変わるところにだけ見出しを入れる", () => {
  const items = buildChatItems([message("a", "u1", at(18, 9)), message("b", "u2", at(18, 10)), message("c", "u1", at(19, 9))], "u1");
  assert.deepEqual(items.map((item) => item.kind), ["date", "message", "message", "date", "message"]);
  assert.equal(items[1].self, true);
  assert.equal(items[2].self, false);
  assert.equal(items[1].time, "09:05");
});

test("チャット：送信中（時刻がまだ無い）のメッセージは、見出しを入れず「送信中…」", () => {
  const items = buildChatItems([message("a", "u1", 0)], "u1");
  assert.equal(items.length, 1);
  assert.equal(items[0].time, "送信中…");
});

test("チャット：名前が無ければメール、どちらも無ければ「不明なユーザー」。引用も持つ", () => {
  const [, first, second] = buildChatItems([
    message("a", "u1", at(18, 9), { displayName: "", email: "a@example.com", replyTo: { id: "x", author: " 山田 ", message: "元の文" } }),
    message("b", "u2", at(18, 9), { displayName: "", email: "" })
  ]);
  assert.equal(first.author, "a@example.com");
  assert.deepEqual(first.quote, { id: "x", author: "山田", text: "元の文" });
  assert.equal(second.author, "不明なユーザー");
  assert.equal(second.quote, null);
});

test("チャット：ログインしていなければ、自分のメッセージとしない", () => {
  assert.equal(buildChatItems([message("a", "u1", at(18, 9))], "")[1].self, false);
});

test("チャット：接続の表示・引用の抜き出し・送信できるか・新着の数", () => {
  assert.equal(chatStatusLabel("online"), "オンライン");
  assert.equal(chatStatusLabel("unknown"), "未接続");
  assert.equal(replyExcerpt("  短い  "), "短い");
  assert.equal(replyExcerpt("あ".repeat(REPLY_PREVIEW_LIMIT + 5)), `${"あ".repeat(REPLY_PREVIEW_LIMIT)}…`);
  assert.equal(canSendChat({ enabled: true, sending: false, draft: " こんにちは " }), true);
  assert.equal(canSendChat({ enabled: true, sending: false, draft: "   " }), false);
  assert.equal(canSendChat({ enabled: true, sending: true, draft: "a" }), false);
  assert.equal(canSendChat({ enabled: false, sending: false, draft: "a" }), false);
  assert.equal(countLabel(100), "99+");
  assert.equal(countLabel(3), "3");
});

test("チャット：未読の数（読んだ位置より後ろ、自分のは数えない）", () => {
  const messages = [
    { id: "m1", uid: "other", timestamp: 100 },
    { id: "m2", uid: "me", timestamp: 200 },
    { id: "m3", uid: "other", timestamp: 300 },
    { id: "m4", uid: "other", timestamp: 400 }
  ];
  const isOwn = (message) => message.uid === "me";
  assert.equal(countUnreadMessages(messages, { isOwn }), 3);
  assert.equal(countUnreadMessages(messages, { lastReadId: "m2", isOwn }), 2);
  assert.equal(countUnreadMessages(messages, { lastReadId: "m4", isOwn }), 0);
  // 読んだメッセージが一覧に無いときは、読んだときの時刻より新しいものを数える
  assert.equal(countUnreadMessages(messages, { lastReadId: "gone", lastReadTimestamp: 250, isOwn }), 2);
  assert.equal(countUnreadMessages([], { lastReadId: "m1" }), 0);
});

test("normalizeChatMessages は、空白だけのメッセージを除き、古い順に並べ、引用の形を確かめる", async () => {
  const { normalizeChatMessages } = await import("../src/events/chat-state.js");
  const list = normalizeChatMessages({
    b: { message: " 二 ", timestamp: 2, uid: "u1" },
    a: { message: "一", timestamp: 1, replyTo: { id: "x", author: " 山田 ", message: " 元 " } },
    c: { message: "   ", timestamp: 3 },
    d: { message: "引用なし", timestamp: 4, replyTo: { id: "", message: "x" } }
  });
  assert.deepEqual(list.map((message) => message.id), ["a", "b", "d"]);
  assert.equal(list[1].message, "二");
  assert.deepEqual(list[0].replyTo, { id: "x", author: "山田", message: "元" });
  assert.equal(list[2].replyTo, null);
  assert.deepEqual(normalizeChatMessages(null), []);
});

test("buildReplyTarget は、名前が無ければメールで、空のメッセージは引用しない", async () => {
  const { buildReplyTarget } = await import("../src/events/chat-state.js");
  assert.deepEqual(buildReplyTarget({ id: "m1", message: " 本文 ", email: "a@example.com" }), {
    id: "m1",
    author: "a@example.com",
    message: "本文"
  });
  assert.equal(buildReplyTarget({ id: "m1", message: " " }), null);
  assert.equal(buildReplyTarget(null), null);
});
