// faculties-panel.js: 学部・学科設定のパネル（FacultiesPanel.vue）の動きです。状態は faculties-state.js、下書きとの変換は faculty-draft.js。
// ログインしたら学部・学科の一覧を購読し、届いたら下書きを入れ直す。
import { effectScope, onScopeDispose, watch } from "vue";
import { ensureString } from "../../scripts/shared/text.js";
import { normalizeFacultyList } from "../lib/gl-faculty-utils.js";
import { watchFacultyCatalog, saveFacultyCatalog } from "../services/faculty-catalog.js";
import { authState } from "./auth-state.js";
import { facultiesState, describeCatalogMeta } from "./faculties-state.js";
import { toDraft, fromDraft } from "./faculty-draft.js";

/** 保存されている一覧（元に戻すときと、変わったかを比べるときに使う） */
let saved = [];
const signatureOf = (list) => JSON.stringify(list);

function setStatus(text, variant = "info") {
  facultiesState.status = { text: ensureString(text), variant };
}

function applyCatalog(raw) {
  saved = normalizeFacultyList(raw);
  facultiesState.faculties = toDraft(saved);
  facultiesState.savedCount = saved.length;
  facultiesState.loading = false;
  setStatus("");
  facultiesState.meta = describeCatalogMeta(raw);
}

async function save() {
  if (facultiesState.saving) return;
  const { faculties, errors } = fromDraft(facultiesState.faculties);
  if (errors.length) {
    setStatus(errors[0], "error");
    return;
  }
  const normalized = normalizeFacultyList(faculties);
  if (!normalized.length) {
    setStatus("学部カードを1件以上追加してください。", "error");
    return;
  }
  if (signatureOf(normalized) === signatureOf(saved)) {
    setStatus("変更はありません。", "info");
    return;
  }
  facultiesState.saving = true;
  setStatus("保存しています…", "progress");
  try {
    await saveFacultyCatalog(normalized, authState.user);
    setStatus("共通設定を保存しました。", "success");
  } catch (error) {
    console.error("学部・学科の一覧を保存できませんでした", error);
    setStatus("共通設定の保存に失敗しました。", "error");
  } finally {
    facultiesState.saving = false;
  }
}

function reset() {
  facultiesState.faculties = toDraft(saved);
  setStatus("変更を元に戻しました。", "info");
}

/** FacultiesPanel.vue に渡す操作 */
export const facultiesActions = { save: () => void save(), reset };

/** 見張りを始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initFacultiesPanel() {
  const scope = effectScope(true);
  scope.run(() => {
    let stop = null;
    facultiesState.loading = true;
    watch(
      () => Boolean(authState.user),
      (signedIn) => {
        if (!signedIn || stop) return;
        stop = watchFacultyCatalog(applyCatalog, (error) => {
          console.error("学部・学科の一覧を読み込めませんでした", error);
          setStatus("共通設定の読み込みに失敗しました。", "error");
          facultiesState.loading = false;
        });
      },
      { immediate: true }
    );
    onScopeDispose(() => stop?.());
  });
  return () => scope.stop();
}
