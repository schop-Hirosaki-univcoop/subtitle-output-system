<!-- PresenceGroups.vue: 在席の一覧（日程ごとに、その日程を開いているオペレーターの名前）。
  オペレーター画面のバナー（ChannelPresenceList.vue）と、日程の競合のダイアログ（ScheduleConflictForm.vue）で使う。
  id・aria-* は一覧（ul）に付く。組み立ては src/operator/channel-presence-state.js の buildChannelPresenceGroups -->
<template>
  <ul v-if="groups.length" v-bind="$attrs" class="channel-presence-list">
    <li v-for="group in groups" :key="group.key" class="channel-presence-group" :class="{ 'is-active': group.active }">
      <div class="channel-presence-group__label">{{ group.label }}</div>
      <div class="channel-presence-group__names">
        <span v-for="member in group.members" :key="member.key" class="channel-presence-group__name">
          {{ member.name }}<span v-if="member.isSelf" class="channel-presence-self">自分</span>
        </span>
      </div>
    </li>
  </ul>
  <p v-else :id="emptyId" :class="emptyClass" aria-live="polite">{{ emptyText }}</p>
</template>

<script setup>
defineOptions({ inheritAttrs: false });
defineProps({
  /** @type {import('vue').PropType<Array<{ key: string, label: string, active?: boolean, members: Array<{ key: string, name: string, isSelf: boolean }> }>>} */
  groups: { type: Array, required: true },
  /** 誰もいないときの文 */
  emptyText: { type: String, required: true },
  emptyId: { type: String, default: undefined },
  emptyClass: { type: String, default: undefined }
});
</script>

<style scoped>
.channel-presence-list{
  list-style:none;
  margin:0;
  padding:0;
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-related);
}
.channel-presence-group{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  background:rgba(18,26,44,.65);
  border:0.0625rem solid rgba(63,86,124,.55);
}
.channel-presence-group__label{
  font-weight:600;
}
.channel-presence-group__names{
  display:flex;
  flex-wrap:wrap;
  gap:var(--space-inner);
  color:var(--muted);
}
.channel-presence-group__name{
  display:flex;
  align-items:center;
  gap:var(--space-inner);
}
.channel-presence-self{
  display:inline-flex;
  align-items:center;
  font-size:0.75rem;
  font-weight:600;
  padding:var(--padding-tag);
  border-radius:64rem;
  background:rgba(93,208,255,.22);
  color:var(--accent, #5dd0ff);
}
</style>
