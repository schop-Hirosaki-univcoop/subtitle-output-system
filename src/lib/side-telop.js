// side-telop.js: 右サイドテロップの文言の一覧と番号を整える関数です（Vue も DOM も Firebase も使わない）。
import { ensureString } from "../../scripts/shared/text.js";

/** 文言がまだ無い日程に入れる文言 */
export const DEFAULT_SIDE_TELOP_ITEMS = Object.freeze([
  "まずは自己紹介です…",
  "質問や不安・悩みをどんどん送ってみよう！",
  "沢山の質問ありがとうございました！"
]);

/** 文言の一覧（空の文言は除く。1件も無ければ初めの文言） */
export function normalizeSideTelopItems(items) {
  const list = (Array.isArray(items) ? items : []).map((item) => ensureString(item)).filter(Boolean);
  return list.length ? list : [...DEFAULT_SIDE_TELOP_ITEMS];
}

/** 表示中の番号を、一覧の中に収めます（整数でなければ 0） */
export function clampSideTelopIndex(index, items) {
  if (!Array.isArray(items) || !items.length) return 0;
  return Math.min(Math.max(Number.isInteger(index) ? index : 0, 0), items.length - 1);
}

/** 選んでいる番号を一覧の中に収めます（選んでいなければ fallback を収めたもの。それも無ければ null） */
export function clampSideTelopSelection(index, items, fallback = null) {
  if (!Array.isArray(items) || !items.length) return null;
  if (Number.isInteger(index)) return Math.min(Math.max(index, 0), items.length - 1);
  return Number.isInteger(fallback) ? clampSideTelopIndex(fallback, items) : null;
}
