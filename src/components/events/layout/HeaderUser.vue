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

<style scoped>
.user-label{ font-weight:500; letter-spacing:0.0078125em; }
.flow-user-info{
  display:flex;
  flex-direction:column;
  align-items:flex-start;
  gap:var(--space-related);
  text-align:left;
  min-width:clamp(8rem, 28vw,32rem);
}
.flow-user-info__label{
  display:block;
  max-width:100%;
}
.flow-user-info__footer{
  display:flex;
  align-items:flex-end;
  justify-content:flex-end;
  gap:var(--space-item);
  width:100%;
  flex-wrap:wrap;
}
.flow-user-info__meta{
  margin-right:auto;
}
.flow-user-info__logout{
  white-space:nowrap;
}
@media (max-width: 32em) {
  .flow-user-info{
      width:100%;
      min-width:0;
    }
  .flow-user-info__footer{
      justify-content:space-between;
    }
}
.hub-meta-note{
  font-size:0.75rem;
  color:var(--muted);
}
</style>
