// mount-channel-presence.js: オペレーター画面のバナーの「オペレーターの選択状況」（Vue）を、#op-channel-presence-root にマウントします。
import { createApp } from "vue";
import ChannelPresenceList from "./components/operator/ChannelPresenceList.vue";

/** @param {Document} doc */
export function mountChannelPresence(doc = document) {
  const container = doc.getElementById("op-channel-presence-root");
  if (!container) {
    console.warn("[Vue] オペレーターの選択状況のマウント先（#op-channel-presence-root）が見つかりません");
    return null;
  }
  const vueApp = createApp(ChannelPresenceList);
  vueApp.mount(container);
  return vueApp;
}
