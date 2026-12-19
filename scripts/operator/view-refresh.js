// view-refresh.js: オペレーター画面のバナー（ChannelBanner.vue）と操作のバー（TelopActionBar.vue）を、
// 決めるための値が変わったら描き直します。値の変わり目は、テロップ操作の状態（src/operator/operator-state.js）を見張って知り、
// 同じ処理の中で何度変わっても、次のマイクロタスクで1回だけ描き直す。
// 以前は、値を変えた所がそれぞれ renderChannelBanner()・refreshActionPanel() を手で呼んでいた（約20か所）。
import { watch } from "vue";
import { operatorState, operatorSession } from "../../src/operator/operator-state.js";
import * as Questions from "./questions.js";

/** バナー・操作のバーが読む state の値 */
const STATE_KEYS = [
  "activeEventId",
  "activeScheduleId",
  "activeScheduleLabel",
  "currentSchedule",
  "selectionConfirmed",
  "scheduleMetadata",
  "eventsById",
  "channelAssignment",
  "displaySession",
  "displaySessions",
  "isDisplaySessionActive",
  "renderChannelOnline",
  "renderState",
  "displayAsset",
  "isChannelLocking",
  "operatorPresenceEventId",
  "operatorPresenceByUser",
  "selectedRowData"
];

/** バナー・操作のバーが読む、ログインと文脈の値 */
const SESSION_KEYS = ["isAuthorized", "pageContext", "operatorIdentity"];

/**
 * @param {import('./app.js').OperatorApp} app
 * @returns {{ request: () => void, stop: () => void }}
 */
export function startViewRefresh(app) {
  let scheduled = false;
  const request = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      Questions.refreshActionPanel(app);
      app.uiRenderer.renderChannelBanner();
    });
  };
  const stop = watch(
    () => [...STATE_KEYS.map((key) => operatorState[key]), ...SESSION_KEYS.map((key) => operatorSession[key])],
    request
  );
  request();
  return { request, stop };
}
