// faculties-state.js: 学部・学科設定（FacultiesPanel.vue）の状態です。
// 読み込み・保存は scripts/events/panels/gl-faculties-panel.js が行い、ここに中身を入れます。
import { reactive, inject } from "vue";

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
