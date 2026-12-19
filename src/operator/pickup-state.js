// pickup-state.js: Pick Up Question のパネルの、読み込み中の表示・知らせ・ジャンルの絞り込み・ダイアログ（追加・編集・削除の確認）の状態です。
// 一覧・選択・読み込み中の表示は src/operator/pickup.js の pickupView（購読のデータから求める）。動きも pickup.js。
import { reactive, inject } from "vue";
import { GENRE_OPTIONS, GENRE_ALL_VALUE } from "../../scripts/operator/constants.js";

export const PICKUP_KEY = Symbol("pickup-actions");

export const PICKUP_LOADER_STEPS = [
  { label: "初期化", message: "Pick Upパネルを初期化しています…" },
  { label: "取得", message: "Pick Up一覧を取得しています…" },
  { label: "表示更新", message: "表示を更新しています…" },
  { label: "監視開始", message: "リアルタイム監視を開始しています…" },
  { label: "完了", message: "準備が整いました！" }
];

/** 絞り込みのタブ：すべて＋ジャンル */
export const PICKUP_FILTER_TABS = [{ value: GENRE_ALL_VALUE, label: "すべて" }].concat(
  GENRE_OPTIONS.map((label) => ({ value: label, label }))
);

/** ジャンルの選択肢。今のジャンルが一覧に無ければ（古いデータ）、最後に足す */
export function genreChoices(current = "") {
  const value = String(current || "");
  return value && !GENRE_OPTIONS.includes(value) ? GENRE_OPTIONS.concat(value) : GENRE_OPTIONS;
}

/** 削除の確認の言葉（質問は40字まで） */
export function pickupDeleteMessage(question) {
  const text = String(question || "");
  return `「${text.length > 40 ? `${text.slice(0, 40)}…` : text}」を削除しますか？`;
}

export const pickupState = reactive({
  /** 選んでいる Pick Up の uid */
  selectedId: "",
  /** パネルの上の知らせ（空なら出さない） */
  alert: "",
  /** 絞り込み中のジャンル（"all" はすべて） */
  filter: GENRE_ALL_VALUE,
  add: { open: false, question: "", genre: GENRE_OPTIONS[0], submitting: false },
  edit: { open: false, question: "", genre: GENRE_OPTIONS[0], submitting: false },
  confirm: { open: false, message: "", submitting: false }
});

/** @returns {{
 *   setFilter: (value: string) => void,
 *   submitAdd: () => void, closeAdd: () => void,
 *   submitEdit: () => void, closeEdit: () => void,
 *   acceptDelete: () => void, closeConfirm: () => void
 * }} */
export function usePickupActions() {
  return inject(PICKUP_KEY);
}
