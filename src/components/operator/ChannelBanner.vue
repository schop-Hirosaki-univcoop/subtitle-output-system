<!-- ChannelBanner.vue: オペレーター画面のバナー（ディスプレイの状態・表示している日程・「固定」のボタン・オペレーターの選択状況）。
  中身は src/operator/telop-view.js の channelBanner（状態から求める） -->
<template>
  <div id="op-channel-banner" role="region" aria-live="polite" :hidden="!state.shown">
    <div class="channel-banner__heading">
      <span id="op-channel-status" class="channel-banner__status" :class="{ 'is-alert': state.status.alert }">{{ state.status.text }}</span>
      <button
        id="op-channel-lock-button"
        class="btn btn-primary btn-sm"
        type="button"
        :disabled="state.lock.disabled"
        @click="actions.lock()"
      >{{ state.lock.label }}</button>
    </div>
    <div class="channel-banner__body">
      <div class="channel-banner__assignment" role="status">
        <span class="channel-banner__assignment-label">ディスプレイ</span>
        <span id="op-channel-assignment" class="channel-banner__assignment-value">{{ state.assignment }}</span>
      </div>
      <div>
        <div class="channel-banner__assignment-label">オペレーターの選択状況</div>
        <ChannelPresenceList />
      </div>
    </div>
  </div>
</template>

<script setup>
import ChannelPresenceList from "./ChannelPresenceList.vue";
import { useChannelBannerActions } from "../../operator/channel-banner-state.js";
import { channelBanner as state } from "../../operator/telop-view.js";

const actions = useChannelBannerActions();
</script>
