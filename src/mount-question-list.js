// mount-question-list.js: 質問の一覧（Vue）をマウントし、OperatorApp の state と結び付けます（question-list-controller.js）。
import { createApp } from "vue";
import QuestionList from "./components/QuestionList.vue";
import { QUESTION_LIST_KEY } from "./operator/question-list-state.js";
import { createQuestionListController } from "./operator/question-list-controller.js";
import { resolveNormalScheduleKey, loadingUids, loadingUidStates } from "../scripts/operator/questions.js";

/**
 * 質問の一覧をマウントします。OperatorApp の生成直後に呼び出します。
 * @param {import('../scripts/operator/app.js').OperatorApp} operatorApp
 * @param {Element | null | undefined} container
 * @returns {import('vue').App | null}
 */
export function mountQuestionList(operatorApp, container) {
  if (!operatorApp || !container) {
    console.warn("[Vue] 質問一覧のマウント先が見つかりません");
    return null;
  }
  const controller = createQuestionListController(operatorApp, {
    resolveNormalScheduleKey,
    loading: { uids: loadingUids, states: loadingUidStates }
  });
  const vueApp = createApp(QuestionList);
  vueApp.provide(QUESTION_LIST_KEY, {
    select: (uid) => controller.select(uid),
    check: (uid, checked) => controller.check(uid, checked)
  });
  vueApp.mount(container);
  controller.start();
  return vueApp;
}
