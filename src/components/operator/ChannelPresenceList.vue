<!-- ChannelPresenceList.vue: オペレーター画面のバナーの「オペレーターの選択状況」（誰がどの日程を開いているか）。
  中身は scripts/operator/ui-renderer.js の renderChannelPresenceList が channelPresenceState に入れる -->
<template>
  <PresenceGroups
    id="op-channel-presence-list"
    aria-live="polite"
    :groups="state.groups"
    empty-id="op-channel-presence-empty"
    empty-text="このイベントで選択中のオペレーターはいません。"
  />
</template>

<script setup>
import PresenceGroups from "../PresenceGroups.vue";
import { channelPresenceState as state } from "../../operator/channel-presence-state.js";
</script>
