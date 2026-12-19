// gl-faculties-panel.js: 学部・学科設定の読み込みと保存です。画面（src/components/events/FacultiesPanel.vue）は、
// src/events/faculties-state.js の状態から描かれます。下書きとの変換は src/events/faculty-draft.js。
import {
  glIntakeFacultyCatalogRef,
  onValue,
  set,
  serverTimestamp
} from "../../shared/firebase/client.js";
import { formatDateTimeLocal, logError } from "../helpers.js";
import { ensureString } from "../../shared/text.js";
import { normalizeFacultyList } from "../../../src/lib/gl-faculty-utils.js";
import { facultiesState } from "../../../src/events/faculties-state.js";
import { toDraft, fromDraft } from "../../../src/events/faculty-draft.js";

function createSignature(list) {
  try {
    return JSON.stringify(list);
  } catch (error) {
    return "";
  }
}

export class GlFacultyAdminManager {
  constructor(app) {
    this.app = app;
    this.catalogUnsubscribe = null;
    this.originalFaculties = [];
    this.originalSignature = "";
    this.catalogMeta = { updatedAt: 0, updatedByUid: "", updatedByName: "" };
    this.showLoading(true);
    this.app.auth.onAuthStateChanged((user) => {
      if (user && !this.catalogUnsubscribe) {
        this.attachListeners();
      }
    });
  }

  /** FacultiesPanel.vue のボタンから呼ぶ操作 */
  get actions() {
    return {
      save: () => {
        if (facultiesState.saving) {
          return;
        }
        this.handleSave().catch((error) => {
          logError("Failed to save faculty catalog", error);
          this.setStatus("共通設定の保存に失敗しました。", "error");
          facultiesState.saving = false;
        });
      },
      reset: () => this.handleReset()
    };
  }

  attachListeners() {
    if (this.catalogUnsubscribe) {
      return;
    }
    this.catalogUnsubscribe = onValue(
      glIntakeFacultyCatalogRef,
      (snapshot) => {
        const value = snapshot.val() || {};
        this.applyCatalog(value);
      },
      (error) => {
        logError("Failed to fetch faculty catalog", error);
        this.setStatus("共通設定の読み込みに失敗しました。", "error");
        this.showLoading(false);
      }
    );
  }

  showLoading(flag) {
    facultiesState.loading = Boolean(flag);
  }

  setStatus(message, variant = "info") {
    facultiesState.status = { text: ensureString(message), variant };
  }

  updateMetaDisplay() {
    const parts = [];
    const updatedAt = Number(this.catalogMeta.updatedAt) || 0;
    const updatedBy = ensureString(this.catalogMeta.updatedByName || this.catalogMeta.updatedByUid);
    if (updatedAt > 0) {
      const formatted = formatDateTimeLocal(new Date(updatedAt));
      if (formatted) {
        parts.push(`最終更新: ${formatted}`);
      }
    }
    if (updatedBy) {
      parts.push(`更新者: ${updatedBy}`);
    }
    facultiesState.meta = parts.join(" ／ ");
  }

  applyCatalog(raw) {
    const faculties = normalizeFacultyList(raw);
    const meta = raw && typeof raw === "object" ? raw : {};
    this.originalFaculties = faculties;
    this.originalSignature = createSignature(faculties);
    this.catalogMeta = {
      updatedAt: Number(meta.updatedAt) || 0,
      updatedByUid: ensureString(meta.updatedByUid),
      updatedByName: ensureString(meta.updatedByName)
    };
    facultiesState.faculties = toDraft(faculties);
    facultiesState.savedCount = faculties.length;
    this.showLoading(false);
    this.setStatus("", "info");
    this.updateMetaDisplay();
  }

  collectFaculties() {
    const result = fromDraft(facultiesState.faculties);
    return {
      normalized: normalizeFacultyList(result.faculties),
      errors: result.errors
    };
  }

  hasChanges(nextFaculties) {
    return createSignature(nextFaculties) !== this.originalSignature;
  }

  async handleSave() {
    const { normalized, errors } = this.collectFaculties();
    if (errors.length) {
      this.setStatus(errors[0], "error");
      return;
    }
    if (!normalized.length) {
      this.setStatus("学部カードを1件以上追加してください。", "error");
      return;
    }
    if (!this.hasChanges(normalized)) {
      this.setStatus("変更はありません。", "info");
      return;
    }
    facultiesState.saving = true;
    this.setStatus("保存しています…", "progress");
    const user = this.app?.currentUser || null;
    const payload = {
      faculties: normalized,
      updatedAt: serverTimestamp(),
      updatedByUid: ensureString(user?.uid),
      updatedByName: ensureString(user?.displayName) || ensureString(user?.email)
    };
    try {
      await set(glIntakeFacultyCatalogRef, payload);
      this.setStatus("共通設定を保存しました。", "success");
    } finally {
      facultiesState.saving = false;
    }
  }

  handleReset() {
    facultiesState.faculties = toDraft(this.originalFaculties);
    this.setStatus("変更を元に戻しました。", "info");
  }

  resetFlowState() {
    this.setStatus("", "info");
  }

  resetContext() {
    // No event-specific context to reset.
  }
}
