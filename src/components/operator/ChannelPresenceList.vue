<!-- ChannelPresenceList.vue: オペレーター画面のバナーの「オペレーターの選択状況」（誰がどの日程を開いているか）。
  中身は scripts/operator/ui-renderer.js の renderChannelPresenceList が channelPresenceState に入れる -->
<template>
  <ul v-if="state.groups.length" id="op-channel-presence-list" class="channel-presence-list" aria-live="polite">
    <li
      v-for="group in state.groups"
      :key="group.key"
      class="channel-presence-group"
      :class="{ 'is-active': group.active }"
    >
      <div class="channel-presence-group__label">{{ group.label }}</div>
      <div class="channel-presence-group__names">
        <span v-for="member in group.members" :key="member.key" class="channel-presence-group__name">
          {{ member.name }}<span v-if="member.isSelf" class="channel-presence-self">自分</span>
        </span>
      </div>
    </li>
  </ul>
  <p v-else id="op-channel-presence-empty">このイベントで選択中のオペレーターはいません。</p>
</template>

<script setup>
import { channelPresenceState as state } from "../../operator/channel-presence-state.js";
</script>
