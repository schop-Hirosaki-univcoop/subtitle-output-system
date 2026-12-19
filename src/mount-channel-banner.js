// mount-channel-banner.js: オペレーター画面のバナー（Vue）を、#op-channel-banner-root にマウントします。
import { createApp } from "vue";
import ChannelBanner from "./components/operator/ChannelBanner.vue";
import { CHANNEL_BANNER_KEY } from "./operator/channel-banner-state.js";

/**
 * @param {import('../scripts/operator/app.js').OperatorApp} app
 * @param {Document} doc
 */
export function mountChannelBanner(app, doc = document) {
  const container = doc.getElementById("op-channel-banner-root");
  if (!container) {
    console.warn("[Vue] バナーのマウント先（#op-channel-banner-root）が見つかりません");
    return null;
  }
  const vueApp = createApp(ChannelBanner);
  vueApp.provide(CHANNEL_BANNER_KEY, {
    // 利用者が明示的に押した「固定」は、表示中の割り当てを前提に引き継ぐ
    lock: () => app.lockDisplayToCurrentSchedule({ takeover: true })
  });
  vueApp.mount(container);
  return vueApp;
}
