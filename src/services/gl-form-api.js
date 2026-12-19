// gl-form-api.js: GL 応募フォーム（GlForm.vue）が使う、データベースにつないだ窓口です。
// Firebase の SDK とデータベースの用意はここだけで行い、読み書きの中身は src/services/gl-form.js（Firebase なしでテストできる）に任せる。
import { ref, get, push, set, serverTimestamp } from "../../scripts/shared/firebase/sdk-database.js";
import { getFirebaseDatabase } from "../../scripts/shared/firebase/app.js";
import {
  loadGlFormContext,
  submitGlApplication,
  readGlFormSlug,
  buildGlApplicationPayload
} from "./gl-form.js";

/**
 * @param {{ database?: unknown, ops?: { ref: Function, get: Function, push: Function, set: Function, serverTimestamp: Function } }} [options]
 */
export function createGlFormApi({ database = getFirebaseDatabase(), ops = { ref, get, push, set, serverTimestamp } } = {}) {
  return {
    /** 募集 URL（location.search）から、フォームに必要な情報を読み込む */
    loadContext(search = globalThis.location?.search || "") {
      return loadGlFormContext({ database, slug: readGlFormSlug(search), ops });
    },
    /** 入力を保存する形にして送る */
    submit({ eventId, slug, fields }) {
      const payload = buildGlApplicationPayload({ eventId, slug, timestamp: ops.serverTimestamp(), fields });
      return submitGlApplication({ database, eventId, payload, ops });
    }
  };
}
