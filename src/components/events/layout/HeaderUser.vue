<!-- HeaderUser.vue: ヘッダーの、ログインしている人とログアウト（L）。その下に登録イベント数 -->
<template>
  <div class="flow-user-info">
    <span v-if="userLabel" class="user-label flow-user-info__label" :aria-label="`ログイン中: ${userLabel}`">{{ userLabel }}</span>
    <div class="flow-user-info__footer">
      <div id="events-meta" class="hub-meta-note flow-user-info__meta" :hidden="!eventCountNote">{{ eventCountNote }}</div>
      <button
        class="btn btn-ghost btn-sm flow-user-info__logout"
        type="button"
        :disabled="state.signingOut"
        @click="logout()"
      >
        ログアウト <kbd>L</kbd>
      </button>
    </div>
  </div>
</template>

<script setup>
import { useEventsAuth } from "../../../composables/useEventsAuth.js";
import { eventCountNote } from "../../../events/flow.js";

const { state, userLabel, logout } = useEventsAuth();
</script>
