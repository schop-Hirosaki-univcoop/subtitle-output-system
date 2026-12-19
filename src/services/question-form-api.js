// question-form-api.js: 質問フォーム（QuestionForm.vue）が使う、データベースにつないだ窓口です。
// Firebase の SDK とデータベースの用意はここだけで行い、読み書きの中身は src/services/question-form-context.js・src/services/question-submission.js に任せる。
import { ref, update } from "../../scripts/shared/firebase/sdk-database.js";
import { getFirebaseDatabase } from "../../scripts/shared/firebase/app.js";
import { fetchContextFromToken } from "./question-form-context.js";
import { normalizeContextData } from "../lib/question-form-context.js";
import { submitQuestionRecord } from "./question-submission.js";

/**
 * @param {{ database?: unknown, databaseOps?: { ref: Function, update: Function } }} [options]
 */
export function createQuestionFormApi({ database = getFirebaseDatabase(), databaseOps = { ref, update } } = {}) {
  return {
    /** リンクの token から、イベントと日程の情報を読む（フォームで使う形にそろえる。読めなければ例外） */
    async loadContext(token) {
      return normalizeContextData(await fetchContextFromToken(database, token));
    },
    /** 質問を送る */
    submit({ controller, token, submission, context }) {
      return submitQuestionRecord({ database, controller, token, submission, context, databaseOps });
    }
  };
}
