<!-- ChannelPresenceList.vue: オペレーター画面のバナーの「オペレーターの選択状況」（誰がどの日程を開いているか）。
  中身は src/operator/telop-view.js の channelPresenceGroups（状態から求める） -->
<template>
  <PresenceGroups
    id="op-channel-presence-list"
    aria-live="polite"
    :groups="groups"
    empty-id="op-channel-presence-empty"
    empty-text="このイベントで選択中のオペレーターはいません。"
  />
</template>

<script setup>
import PresenceGroups from "../PresenceGroups.vue";
import { channelPresenceGroups as groups } from "../../operator/telop-view.js";
</script>

<style scoped>
#op-channel-presence-empty{
  margin:0;
  font-size:0.75rem;
  color:var(--muted);
}
</style>
