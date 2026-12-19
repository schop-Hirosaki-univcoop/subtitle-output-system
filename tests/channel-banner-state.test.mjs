import { test } from "node:test";
import assert from "node:assert/strict";

import { computeChannelBanner } from "../src/operator/channel-banner-state.js";

const base = {
  shown: true,
  assetChecked: true,
  assetAvailable: true,
  renderOnline: true,
  displaySessionActive: true,
  displayActive: true,
  hasAssignment: true,
  channelAligned: true,
  assignmentSummary: "1日目（10:00〜12:00）",
  canLock: true
};

test("バナー：同期しているときは「固定済み」で押せない", () => {
  assert.deepEqual(computeChannelBanner(base), {
    shown: true,
    status: { text: "ディスプレイと日程が同期しています。", alert: false },
    assignment: "1日目（10:00〜12:00）",
    lock: { label: "固定済み", disabled: true }
  });
});

test("バナー：別の日程に固定されているときは「この日程に切り替え」", () => {
  const banner = computeChannelBanner({ ...base, channelAligned: false });
  assert.equal(banner.status.text, "ディスプレイは1日目（10:00〜12:00）に固定されています。");
  assert.equal(banner.status.alert, true);
  assert.deepEqual(banner.lock, { label: "この日程に切り替え", disabled: false });
});

test("バナー：割り当てが無いときは「未確定」と「この日程に固定」。日程を選んでいなければ押せない", () => {
  const banner = computeChannelBanner({ ...base, hasAssignment: false, assignmentSummary: "", canLock: false });
  assert.equal(banner.status.text, "ディスプレイの日程が未確定です。");
  assert.equal(banner.assignment, "—");
  assert.deepEqual(banner.lock, { label: "この日程に固定", disabled: true });
});

test("バナー：つながっていない・ページが無いときの文。ページが無ければ「ページ未配置」", () => {
  assert.equal(computeChannelBanner({ ...base, renderOnline: false }).status.text, "ディスプレイの画面との接続が切れています。");
  const offline = computeChannelBanner({ ...base, displaySessionActive: false, displayActive: false, canLock: false });
  assert.equal(offline.status.text, "ディスプレイが接続されていません。");
  assert.equal(offline.lock.label, "この日程に固定");
  assert.deepEqual(computeChannelBanner({ ...base, assetAvailable: false }).lock, { label: "ページ未配置", disabled: true });
});
