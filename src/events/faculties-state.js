// faculties-state.js: 学部・学科設定（FacultiesPanel.vue）の状態です。
// 読み込み・保存は src/events/faculties-panel.js が行い、ここに中身を入れます。
import { reactive, inject } from "vue";
import { ensureString } from "../../scripts/shared/text.js";
import { formatDateTimeLocal } from "../../scripts/events/helpers.js";

export const FACULTIES_KEY = Symbol("faculties-actions");

export const facultiesState = reactive({
  /** 共通設定を読み込んでいる間 */
  loading: true,
  /** 上の右に出す知らせ（variant: info・progress・success・error） */
  status: { text: "", variant: "info" },
  /** 最終更新・更新者 */
  meta: "",
  /** 編集中の学部カード（faculty-draft.js の下書き） */
  faculties: [],
  /** 保存してある学部の数（変更を破棄を押せるか） */
  savedCount: 0,
  saving: false
});

/** @returns {{ save: () => void, reset: () => void }} */
export function useFacultiesActions() {
  return inject(FACULTIES_KEY);
}

/** 最終更新の日時と、更新した人の文 */
export function describeCatalogMeta(raw) {
  const meta = raw && typeof raw === "object" ? raw : {};
  const parts = [];
  const updatedAt = Number(meta.updatedAt) || 0;
  if (updatedAt > 0) parts.push(`最終更新: ${formatDateTimeLocal(new Date(updatedAt))}`);
  const updatedBy = ensureString(meta.updatedByName) || ensureString(meta.updatedByUid);
  if (updatedBy) parts.push(`更新者: ${updatedBy}`);
  return parts.join(" ／ ");
}
