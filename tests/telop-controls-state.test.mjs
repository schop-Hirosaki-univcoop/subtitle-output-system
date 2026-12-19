import { test } from "node:test";
import assert from "node:assert/strict";

import { computeActionPanel, GENRE_TABS, SUB_TABS } from "../src/operator/telop-controls-state.js";
import { sideTelopSummary, sideTelopSelection } from "../src/operator/side-telop-state.js";

// ディスプレイがつながっていて、日程も合っている状態
const online = {
  assetChecked: true,
  assetAvailable: true,
  renderOnline: true,
  sessionActive: true,
  displayOnline: true,
  channelAligned: true,
  checkedCount: 0,
  selection: null,
  nowShowingUid: ""
};

test("何も選ばず、送出もしていない：押せない送出だけ", () => {
  const panel = computeActionPanel(online);
  assert.equal(panel.mode, "idle");
  assert.equal(panel.info, "行を選択してください");
  assert.equal(panel.showDisplay, true);
  assert.equal(panel.displayDisabled, true);
  assert.equal(panel.showClear, false);
  assert.equal(panel.unanswerDisabled, true);
  assert.equal(panel.editDisabled, true);
});

test("何も選ばず、送出中：送出クリアを出す", () => {
  const panel = computeActionPanel({ ...online, nowShowingUid: "q1" });
  assert.equal(panel.showDisplay, false);
  assert.equal(panel.showClear, true);
  assert.equal(panel.clearDisabled, false);
});

test("未回答の質問を選ぶ：送出と原稿修正が押せ、未回答へ戻すは押せない", () => {
  const panel = computeActionPanel({ ...online, selection: { uid: "q2", name: "りんご", isAnswered: false } });
  assert.equal(panel.mode, "single");
  assert.equal(panel.info, "選択中: りんご");
  assert.equal(panel.showDisplay, true);
  assert.equal(panel.displayDisabled, false);
  assert.equal(panel.editDisabled, false);
  assert.equal(panel.unanswerDisabled, true);
});

test("回答済みの質問を選ぶ：送出は押せず、未回答へ戻すが押せる", () => {
  const panel = computeActionPanel({ ...online, selection: { uid: "q2", name: "りんご", isAnswered: true } });
  assert.equal(panel.displayDisabled, true);
  assert.equal(panel.unanswerDisabled, false);
});

test("送出中の質問を選ぶ：送出の代わりに送出クリア", () => {
  const panel = computeActionPanel({ ...online, nowShowingUid: "q2", selection: { uid: "q2", name: "りんご", isAnswered: true } });
  assert.equal(panel.showDisplay, false);
  assert.equal(panel.showClear, true);
});

test("チェックがあれば、まとめての操作だけ", () => {
  const panel = computeActionPanel({ ...online, checkedCount: 3, selection: { uid: "q2", name: "りんご", isAnswered: false } });
  assert.equal(panel.mode, "multi");
  assert.equal(panel.info, "3件の質問を選択中");
  assert.equal(panel.batchDisabled, false);
  assert.equal(panel.showDisplay, false);
});

test("ディスプレイが使えないときは、送出も送出クリアも出さない", () => {
  const notConnected = computeActionPanel({ ...online, sessionActive: false, displayOnline: false, selection: { uid: "q2", name: "りんご", isAnswered: false } });
  assert.equal(notConnected.mode, "inactive");
  assert.equal(notConnected.info, "ディスプレイが接続されていません");
  assert.equal(notConnected.showDisplay, false);
  assert.equal(notConnected.showClear, false);
  assert.equal(notConnected.editDisabled, true);

  assert.equal(computeActionPanel({ ...online, assetAvailable: false }).info, "ディスプレイのページ（display.html）が見つかりません");
  assert.equal(computeActionPanel({ ...online, renderOnline: false }).info, "ディスプレイの画面との接続が切れています");
});

test("ディスプレイの日程が合っていなければ、固定されている日程を出す", () => {
  assert.equal(
    computeActionPanel({ ...online, channelAligned: false, channelSummary: "「確認用イベント / 1日目」" }).info,
    "ディスプレイは「確認用イベント / 1日目」に固定されています。"
  );
  assert.equal(computeActionPanel({ ...online, channelAligned: false }).info, "ディスプレイの日程が未確定です");
});

test("絞り込みのタブは、すべて＋ジャンル6つ、すべて＋通常質問＋Pick Up Question", () => {
  assert.deepEqual(GENRE_TABS.map((tab) => tab.value), ["all", "学び", "活動", "暮らし", "食・スポット", "移動・季節", "その他"]);
  assert.deepEqual(SUB_TABS.map((tab) => tab.value), ["all", "normal", "puq"]);
});

// ---- 右サイドテロップ ----

test("右サイドテロップ：たたんだときの1行は、表示中の文言", () => {
  assert.deepEqual(sideTelopSummary(["あ", "い"], 1), { text: "い", onAir: true });
  assert.deepEqual(sideTelopSummary(["", "い"], 0), { text: "（未設定）", onAir: true });
  assert.deepEqual(sideTelopSummary([], 0), { text: "まだ文言がありません", onAir: false });
});

test("右サイドテロップ：選んでいれば編集でき、削除は1件は残す", () => {
  assert.deepEqual(sideTelopSelection(["あ", "い"], 1), { label: "#2 を選択中", canEdit: true, canDelete: true, deleteTitle: "" });
  assert.deepEqual(sideTelopSelection(["あ"], 0), { label: "#1 を選択中", canEdit: true, canDelete: false, deleteTitle: "少なくとも1件は残してください" });
  assert.deepEqual(sideTelopSelection(["あ", "い"], null), { label: "テロップを選択してください", canEdit: false, canDelete: false, deleteTitle: "" });
});

// ---- Pick Up Question のダイアログ ----
test("Pick Up Question：ジャンルの選択肢と、削除の確認の言葉", async () => {
  const { genreChoices, pickupDeleteMessage, PICKUP_FILTER_TABS } = await import("../src/operator/pickup-state.js");
  assert.deepEqual(genreChoices("活動"), ["学び", "活動", "暮らし", "食・スポット", "移動・季節", "その他"]);
  assert.deepEqual(genreChoices("昔のジャンル").at(-1), "昔のジャンル");
  assert.equal(pickupDeleteMessage("短い質問"), "「短い質問」を削除しますか？");
  assert.equal(pickupDeleteMessage("あ".repeat(41)), `「${"あ".repeat(40)}…」を削除しますか？`);
  assert.deepEqual(PICKUP_FILTER_TABS.map((tab) => tab.value), ["all", "学び", "活動", "暮らし", "食・スポット", "移動・季節", "その他"]);
});
