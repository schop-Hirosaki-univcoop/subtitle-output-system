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
