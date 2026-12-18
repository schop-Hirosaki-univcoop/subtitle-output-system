// mount-question-list.js: 質問一覧（Vue）を OperatorApp に結び付けてマウントします。
import { createApp } from "vue";
import QuestionList from "./components/QuestionList.vue";
import { OPERATOR_APP_KEY } from "./composables/useOperatorApp.js";

/**
 * 質問一覧をマウントします。OperatorApp の生成直後に呼び出します。
 * @param {import('../scripts/operator/app.js').OperatorApp} operatorApp
 * @param {Element | null | undefined} container
 * @returns {import('vue').App | null}
 */
export function mountQuestionList(operatorApp, container) {
  if (!operatorApp || !container) {
    console.warn("[Vue] 質問一覧のマウント先が見つかりません");
    return null;
  }
  const vueApp = createApp(QuestionList);
  vueApp.provide(OPERATOR_APP_KEY, operatorApp);
  vueApp.mount(container);
  return vueApp;
}
