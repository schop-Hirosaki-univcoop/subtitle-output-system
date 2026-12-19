<!-- AppFooter.vue: 画面の下の帯（作った人・年） -->
<template>
  <footer class="site-footer">

    <div class="credit-line">Created by <span class="credit-highlight">23schop Maruo Kyohei</span></div>

    <div class="credit-line">© {{ COPYRIGHT_YEARS }} Hirosaki Univ. Co-op. SCHOP</div>

  </footer>
</template>

<script setup>
// 年はビルドのときに vite.config.js が入れる（ほかのページの HTML の %COPYRIGHT_YEARS% と同じ）
const COPYRIGHT_YEARS = __COPYRIGHT_YEARS__;
</script>
