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

<style scoped>
#op-channel-banner{
  margin:0;
  padding:var(--padding-surface);
  border:0.0625rem solid rgba(46,64,92,.7);
  border-radius:var(--radius-surface);
  background:linear-gradient(180deg, rgba(24,32,54,.85), rgba(13,19,32,.92));
  box-shadow:0 1rem 2rem rgba(0,0,0,.32);
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  transition:opacity .2s ease;
}
#op-channel-banner .channel-banner__heading{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
}
#op-channel-banner .channel-banner__status{
  font-weight:600;
  font-size:0.75rem;
}
#op-channel-banner .channel-banner__status.is-alert{
  color:var(--accent-danger, #ff6b6b);
}
#op-channel-banner .channel-banner__assignment{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-inner) var(--space-related);
  font-size:0.75rem;
  color:var(--muted);
}
#op-channel-banner .channel-banner__assignment-value{
  font-weight:600;
  color:var(--text);
}
#op-channel-banner .channel-banner__body{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
</style>
