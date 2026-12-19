<!-- AppHeader.vue: events の画面の上の帯（ロゴ・ヘッダーの操作・ログイン中の人・ログアウト）。ログイン中の人とログアウトは HeaderUser.vue。ヘッダーの操作は HeaderActions.vue -->
<template>
  <header class="op-header">
    <div class="header-inner">
      <div class="brand-block" aria-label="管理フロー">
        <span class="brand-mark">TELoP OPS</span>
        <span class="brand-tagline">Broadcast Subtitle Console</span>
      </div>
      <div class="header-actions">
        <div class="header-controls">
          <HeaderActions />
        </div>
        <div class="header-meta">
          <HeaderUser />
        </div>
      </div>
    </div>
  </header>
</template>

<script setup>
import HeaderUser from "./HeaderUser.vue";
import HeaderActions from "../HeaderActions.vue";
</script>

<style scoped>
.header-controls{
  display:flex;
  align-items:center;
  justify-content:flex-end;
  flex-wrap:wrap;
  gap:var(--space-item);
}
@media (max-width: 32em) {
  .header-controls{
      flex:1 1 auto;
    }
}
</style>
