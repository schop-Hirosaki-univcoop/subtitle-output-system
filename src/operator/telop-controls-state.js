// telop-controls-state.js: テロップ操作パネルの「帯」（送出の状況・絞り込み・CSV 出力）と
// 「操作のバー」（送出・送出クリア・未回答へ戻す・原稿修正・まとめて未回答に戻す）と「全選択」の状態です。
// OperatorApp（questions.js・display.js）が中身を入れ、Vue（TelopBand.vue・TelopActionBar.vue・TelopSelectAll.vue）が描きます。
// どのボタンを出し、押せるようにするかは computeActionPanel で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";
import { GENRE_OPTIONS, GENRE_ALL_VALUE } from "../../scripts/operator/constants.js";

export const TELOP_CONTROLS_KEY = Symbol("telop-controls-actions");

/** ジャンルの絞り込み（value は送る値。「すべて」は all） */
export const GENRE_TABS = Object.freeze([
  { value: GENRE_ALL_VALUE, label: "すべて" },
  ...GENRE_OPTIONS.map((genre) => ({ value: genre, label: genre }))
]);

/** 質問種別の絞り込み */
export const SUB_TABS = Object.freeze([
  { value: "all", label: "すべて" },
  { value: "normal", label: "通常質問" },
  { value: "puq", label: "Pick Up Question" }
]);

/** 何も選んでいないときの操作のバー */
export function emptyActionPanel() {
  return {
    mode: "idle",
    info: "行を選択してください",
    showDisplay: true,
    displayDisabled: true,
    showClear: false,
    clearDisabled: true,
    unanswerDisabled: true,
    editDisabled: true,
    batchDisabled: true
  };
}

/**
 * 操作のバーに出すもの・押せるものを決めます。
 * @param {{
 *   assetChecked: boolean,      // display.html があるかを確かめ終えたか
 *   assetAvailable: boolean,    // display.html があるか
 *   renderOnline: boolean,      // ディスプレイの画面とつながっているか
 *   sessionActive: boolean,     // ディスプレイのセッションがあるか
 *   displayOnline: boolean,     // ディスプレイが使えるか
 *   channelAligned: boolean,    // ディスプレイの日程が、選んでいる日程と合っているか
 *   channelSummary: string,     // ディスプレイが固定されている日程の説明
 *   checkedCount: number,       // チェックを付けた質問の数
 *   selection: { uid: string, name: string, isAnswered: boolean } | null,
 *   nowShowingUid: string       // 送出中の質問（無ければ ""）
 * }} input
 */
export function computeActionPanel(input) {
  const {
    assetChecked = false,
    assetAvailable = true,
    renderOnline = true,
    sessionActive = false,
    displayOnline = false,
    channelAligned = true,
    channelSummary = "",
    checkedCount = 0,
    selection = null,
    nowShowingUid = ""
  } = input || {};
  const assetMissing = assetChecked && !assetAvailable;
  const hasBatchSelection = displayOnline && checkedCount > 0;
  const mode = assetMissing || !displayOnline ? "inactive" : hasBatchSelection ? "multi" : selection ? "single" : "idle";
  const batchDisabled = assetMissing || !displayOnline || checkedCount === 0;
  // ディスプレイが使えないときは、送出も送出クリアも出さず、ほかは押せない
  const blocked = (info) => ({
    mode,
    info,
    showDisplay: false,
    displayDisabled: true,
    showClear: false,
    clearDisabled: true,
    unanswerDisabled: true,
    editDisabled: true,
    batchDisabled
  });
  if (assetMissing) return { ...blocked("ディスプレイのページ（display.html）が見つかりません"), batchDisabled: true };
  if (!renderOnline) return { ...blocked("ディスプレイの画面との接続が切れています"), batchDisabled: true };
  if (!sessionActive) return blocked("ディスプレイが接続されていません");
  if (!channelAligned) {
    return {
      ...blocked(channelSummary ? `ディスプレイは${channelSummary}に固定されています。` : "ディスプレイの日程が未確定です"),
      batchDisabled: true
    };
  }
  if (hasBatchSelection) return blocked(`${checkedCount}件の質問を選択中`);

  const canClear = assetAvailable && displayOnline;
  if (!selection) {
    // 何も選んでいない：送出中なら送出クリア、そうでなければ押せない送出
    return {
      mode,
      info: "行を選択してください",
      showDisplay: !nowShowingUid,
      displayDisabled: true,
      showClear: Boolean(nowShowingUid),
      clearDisabled: !canClear,
      unanswerDisabled: true,
      editDisabled: true,
      batchDisabled
    };
  }
  const selectedIsShowing = Boolean(nowShowingUid) && String(selection.uid || "").trim() === nowShowingUid;
  return {
    mode,
    info: `選択中: ${selection.name || "—"}`,
    showDisplay: !selectedIsShowing,
    displayDisabled: Boolean(selection.isAnswered),
    showClear: selectedIsShowing,
    clearDisabled: !canClear,
    unanswerDisabled: !selection.isAnswered,
    editDisabled: false,
    batchDisabled
  };
}

export const telopControlsState = reactive({
  /** 操作のバーを出すか（ログインしているあいだ） */
  shown: false,
  /** 送出の状況 */
  lamp: "is-hidden",
  phase: "-",
  titleHtml: "—",
  questionHtml: "—",
  updated: "—",
  stale: false,
  /** 更新されたときに一瞬光らせる */
  flash: false,
  /** 絞り込み（ジャンルは "" ですべて） */
  subTab: "all",
  genre: "",
  /** CSV の出力範囲（schedule・event） */
  exportScope: "schedule",
  action: emptyActionPanel(),
  selectAll: { checked: false, indeterminate: false }
});

/** @returns {{
 *   switchSubTab: (value: string) => void,
 *   switchGenre: (value: string) => void,
 *   exportUnanswered: () => void,
 *   exportAnswered: () => void,
 *   display: () => void,
 *   clear: () => void,
 *   unanswer: () => void,
 *   edit: () => void,
 *   batchUnanswer: () => void,
 *   selectAll: (checked: boolean) => void
 * }} */
export function useTelopControlsActions() {
  return inject(TELOP_CONTROLS_KEY);
}
