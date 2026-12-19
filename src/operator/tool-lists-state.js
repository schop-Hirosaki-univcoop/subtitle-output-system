// tool-lists-state.js: オペレーター画面の「ルビ辞書」と「Pick Up Question」の一覧の状態です。
// イベント・日程の一覧と同じ部品（EntityList・EntityActionBar）で描く。中身は dictionary-panel.js・pickup-panel.js が入れる。
// 一覧の行と下の操作のバーに出す形づくりは、ここの関数で行う（Vue も DOM も使わない）。
import { shallowReactive, inject } from "vue";

export const TOOL_LISTS_KEY = Symbol("operator-tool-lists-actions");

/** 一覧の行に出す、質問の長さ（下のバーの「選択中」） */
const SUMMARY_LIMIT = 42;

/** 改行や続く空白を1つにして、長ければ切ります。 */
export function summarizeText(text, limit = SUMMARY_LIMIT) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

/** 辞書の語句を、一覧の行にします。無効の語句は薄くし、「無効」の印を付ける。 */
export function dictionaryItems(entries) {
  return (Array.isArray(entries) ? entries : []).map((entry) => ({
    id: entry.uid,
    name: entry.term,
    meta: entry.ruby,
    badge: entry.enabled ? "" : "無効",
    badgeVariant: "muted",
    muted: !entry.enabled
  }));
}

/** 「全N語（有効M語）」 */
export function dictionaryCountText(entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return "登録なし";
  const enabled = list.filter((entry) => entry.enabled).length;
  return `全${list.length}語（有効${enabled}語）`;
}

/**
 * 選んでいる語句から、下のバーに出すものを決めます。
 * 有効にする・無効にするは、選んでいる語句の中に変えられるものがあるときだけ押せる。
 */
export function dictionarySelectionSummary(entries, selectedIds) {
  const list = Array.isArray(entries) ? entries : [];
  const ids = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const selected = list.filter((entry) => ids.has(entry.uid));
  const single = selected.length === 1 ? selected[0] : null;
  return {
    selectedLabel: single ? (single.enabled ? single.term : `${single.term}（無効）`) : "",
    canEnable: selected.some((entry) => !entry.enabled),
    canDisable: selected.some((entry) => entry.enabled),
    allSelected: list.length > 0 && selected.length === list.length,
    someSelected: selected.length > 0 && selected.length < list.length
  };
}

/** Pick Up Question を、一覧の行にします。formatRelative は「N分前」などを返す関数。 */
export function pickupItems(entries, formatRelative = () => "") {
  return (Array.isArray(entries) ? entries : []).map((entry) => {
    const relative = entry.updatedAt ? formatRelative(entry.updatedAt) : "";
    const genre = entry.genre || "その他";
    return {
      id: entry.uid,
      name: entry.question,
      meta: relative ? `${genre}・最終更新 ${relative}` : genre
    };
  });
}

/** 下のバーの「選択中」。選んでいる質問が絞り込みで隠れているときは、そう書く。 */
export function pickupSelectedLabel(entry, visible) {
  if (!entry) return "";
  const snippet = summarizeText(entry.question);
  return visible ? snippet : `${snippet}（絞り込みで非表示）`;
}

export const dictionaryListState = shallowReactive({
  ready: false,
  items: [],
  selectedId: "",
  selectedIds: [],
  countText: "登録なし",
  selectedLabel: "",
  canEnable: false,
  canDisable: false,
  allSelected: false,
  someSelected: false
});

export const pickupListState = shallowReactive({
  ready: false,
  items: [],
  selectedId: "",
  selectedLabel: ""
});

/** @returns {{
 *   dictionary: {
 *     select: (id: string) => void, toggle: (id: string, checked: boolean) => void, toggleAll: (checked: boolean) => void,
 *     edit: (id?: string) => void, remove: () => void, removeSelection: () => void,
 *     enable: () => void, disable: () => void
 *   },
 *   pickup: { select: (id: string) => void, edit: (id?: string) => void, remove: (id?: string) => void }
 * }} */
export function useToolListsActions() {
  return inject(TOOL_LISTS_KEY);
}
