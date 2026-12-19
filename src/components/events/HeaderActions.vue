<!-- HeaderActions.vue: ヘッダーの操作（バックアップ・復元・フルスクリーン） -->
<template>
  <div class="flow-header-actions">
    <button class="btn btn-ghost btn-sm" type="button" @click="actions.openKeyboardHelp()">キーボード操作 <kbd>?</kbd></button>
    <button
      class="btn btn-ghost btn-sm"
      type="button"
      :disabled="busy"
      :aria-busy="header.backupBusy ? 'true' : undefined"
      @click="actions.backup()"
    >
      バックアップ
    </button>
    <!-- 復元は DB 全体を上書きする危険な操作なので、権限のある人だけに、削除と同じ見た目（赤の文字と枠）で出す -->
    <button
      v-if="auth.isSuperAdmin"
      class="btn btn-danger btn-sm"
      type="button"
      :disabled="busy"
      :aria-busy="header.restoreBusy ? 'true' : undefined"
      @click="actions.restore()"
    >
      復元
    </button>
    <button
      class="btn btn-ghost btn-sm"
      type="button"
      :disabled="!header.fullscreenSupported"
      :aria-pressed="header.fullscreenActive ? 'true' : 'false'"
      :title="fullscreenTitle"
      @click="actions.toggleFullscreen()"
    >
      <template v-if="header.fullscreenActive">フルスクリーン解除 <kbd>F</kbd> <kbd>Esc</kbd></template>
      <template v-else>フルスクリーン <kbd>F</kbd></template>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';
import { authState as auth } from '../../events/auth-state.js';

const actions = useShellActions();
const header = shellState.header;
const busy = computed(() => header.backupBusy || header.restoreBusy);
const fullscreenTitle = computed(() => {
  if (!header.fullscreenSupported) return 'このブラウザではフルスクリーン表示に対応していません';
  return header.fullscreenActive ? 'フルスクリーンを終了します' : '画面をフルスクリーン表示します';
});
</script>

<style scoped>
.flow-header-actions{
  display:flex;
  align-items:center;
  gap:var(--space-related);
}
</style>
