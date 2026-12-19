// view-refresh.js: オペレーター画面のバナー（ChannelBanner.vue）と操作のバー（TelopActionBar.vue）を、
// 決めるための値が変わったら描き直します。値の変わり目は state と app のプロパティへの代入で知り（state-observer.js）、
// 同じ処理の中で何度変わっても、次のマイクロタスクで1回だけ描き直す。
// 以前は、値を変えた所がそれぞれ renderChannelBanner()・refreshActionPanel() を手で呼んでいた（約20か所）。
import { observeProperties } from "./state-observer.js";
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

/** バナー・操作のバーが読む app の値（state は入れ替わるので、入れ替わったら見張り直す） */
const APP_KEYS = ["state", "isAuthorized", "pageContext", "operatorIdentity"];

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
  let stopState = observeProperties(app.state, STATE_KEYS, request);
  const stopApp = observeProperties(app, APP_KEYS, (key, value) => {
    if (key === "state") {
      stopState();
      stopState = observeProperties(value, STATE_KEYS, request);
    }
    request();
  });
  request();
  return {
    request,
    stop() {
      stopState();
      stopApp();
    }
  };
}
