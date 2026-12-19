<!-- BaseDialog.vue: ダイアログの外枠（背景と、中身を入れるパネル）。どのダイアログもこれを使う（docs/standards/vue-architecture.md）。
  - 開いているかは hidden で表す。events の画面のダイアログは managed を付け、src/events/dialog-state.js の開いているダイアログを見る
    （開いたら [data-autofocus] か最初の入力にフォーカスを入れ、閉じたら開く前の場所に戻す）。
    ほかは :hidden で渡す
  - 背景を押すと dismiss を出す。persistent なら背景では閉じない
  - variant：fullscreen（画面いっぱい）・inline（パネルの中に重ねる） -->
<template>
  <div
    :id="id"
    :class="['modal', variant ? `modal--${variant}` : null]"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="labelledby"
    :hidden="isHidden"
  >
    <div
      class="modal-backdrop"
      :data-dialog-dismiss="persistent ? null : 'true'"
      @click="persistent ? null : emit('dismiss')"
    ></div>
    <div ref="panel" :id="panelId" :class="['modal-panel', panelClass]">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { isDialogOpen } from "../events/dialog-state.js";

const props = defineProps({
  id: { type: String, required: true },
  /** 見出しの id */
  labelledby: { type: String, required: true },
  hidden: { type: Boolean, default: true },
  /** events の画面のダイアログ：開いているかを dialog-state.js から決め、フォーカスを入れて戻す */
  managed: { type: Boolean, default: false },
  /** "fullscreen"・"inline" */
  variant: { type: String, default: "" },
  /** 背景を押しても閉じない（必ず入力してもらうダイアログ） */
  persistent: { type: Boolean, default: false },
  /** パネルの id（中身を別にマウントするときのマウント先） */
  panelId: { type: String, default: undefined },
  panelClass: { type: [String, Array], default: undefined }
});
const emit = defineEmits(["dismiss"]);

const isHidden = computed(() => (props.managed ? !isDialogOpen(props.id) : props.hidden));
const panel = ref(null);
let lastFocused = null;

if (props.managed) {
  watch(isHidden, async (hidden) => {
    if (!hidden) {
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      await nextTick();
      const target = panel.value?.querySelector("[data-autofocus]") || panel.value?.querySelector("input, button, select, textarea");
      requestAnimationFrame(() => target?.focus());
      return;
    }
    const toFocus = lastFocused;
    lastFocused = null;
    if (toFocus?.isConnected) toFocus.focus();
  });
}
</script>

<style scoped>
.modal-backdrop{
  position:absolute;
  inset:0;
  background:rgba(5,11,23,.72);
  backdrop-filter:blur(0.5rem);
}
.modal-panel{
  position:relative;
  z-index:1;
  width:min(32rem, 92vw);
  max-height:88vh;
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  background:linear-gradient(180deg, rgba(18,26,42,.96), rgba(10,16,28,.94));
  border:0.0625rem solid rgba(58,86,126,.6);
  box-shadow:var(--shadow-dialog);
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  overflow:auto;
}
.modal--fullscreen{
  align-items:stretch;
  justify-content:stretch;
}
.modal--fullscreen .modal-panel{
  width:100%;
  max-width:none;
  height:100%;
  max-height:none;
  border-radius:0;
  margin:0;
}
.modal--inline .modal-backdrop{
  background:rgba(5,11,23,.6);
  backdrop-filter:blur(0.25rem);
}
</style>
