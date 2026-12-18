// useOperatorApp.js: OperatorApp インスタンスにアクセスする composable
import { inject, shallowRef } from "vue";

/** mountQuestionList が OperatorApp を provide するときのキー */
export const OPERATOR_APP_KEY = Symbol("operatorApp");

/**
 * OperatorApp インスタンスにアクセスする composable。
 * OperatorApp は Vue の外で状態を書き換えるため、リアクティブ化（Proxy 化）せずにそのまま渡します。
 * 表示の更新は QuestionList が app.questionListRefresh とプロパティへの代入の検知で行います。
 * @returns {{ app: import('vue').ShallowRef<import('../../scripts/operator/app.js').OperatorApp | null> }}
 */
export function useOperatorApp() {
  const provided = inject(OPERATOR_APP_KEY, null);
  const app = shallowRef(provided);
  if (!provided) {
    console.warn("[Vue] OperatorApp が見つかりません");
  }
  return { app };
}
