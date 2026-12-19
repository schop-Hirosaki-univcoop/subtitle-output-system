// side-telop-state.js: テロップ操作パネルの「右サイドテロップ」（SideTelopPanel.vue・SideTelopDialog.vue）の状態です。
// 保存・購読・ディスプレイへの反映は scripts/operator/panels/side-telop-panel.js が行い、ここに中身を入れます。
// たたんだときの1行・選択の表示・押せるボタンは、下の関数で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";

export const SIDE_TELOP_KEY = Symbol("side-telop-actions");

const text = (value) => (typeof value === "string" ? value.trim() : String(value ?? "").trim());

/** たたんだときの1行（表示中の文言） */
export function sideTelopSummary(entries, activeIndex) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return { text: "まだ文言がありません", onAir: false };
  return { text: text(list[activeIndex]) || "（未設定）", onAir: true };
}

/** 選んでいる文言の表示と、編集・削除を押せるか（削除は1件は残す） */
export function sideTelopSelection(entries, selectedIndex) {
  const list = Array.isArray(entries) ? entries : [];
  const hasSelection = Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < list.length;
  const lastOne = list.length <= 1;
  return {
    label: hasSelection ? `#${selectedIndex + 1} を選択中` : "テロップを選択してください",
    canEdit: hasSelection,
    canDelete: hasSelection && !lastOne,
    deleteTitle: hasSelection && lastOne ? "少なくとも1件は残してください" : ""
  };
}

export const sideTelopState = reactive({
  /** 欄を開いているか（たたんでいる間は、表示中の文言の1行だけ） */
  expanded: false,
  /** 日程が決まっていて、操作できるか */
  enabled: false,
  /** 登録した文言 */
  entries: [],
  /** ディスプレイに出している文言 */
  activeIndex: 0,
  /** 選んでいる文言（無ければ null） */
  selectedIndex: null,
  /** 追加・編集のダイアログ */
  dialog: { editing: false, text: "", error: "" }
});

/** @returns {{
 *   toggle: () => void,
 *   select: (index: number) => void,
 *   activate: (index: number) => void,
 *   add: () => void,
 *   edit: () => void,
 *   remove: () => void,
 *   registerDialog: (element: HTMLElement) => void,
 *   submitDialog: () => void,
 *   closeDialog: () => void
 * }} */
export function useSideTelopActions() {
  return inject(SIDE_TELOP_KEY);
}
