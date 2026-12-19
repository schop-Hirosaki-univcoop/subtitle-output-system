<!-- BaseDialog.vue: ダイアログの外枠（背景と、中身を入れるパネル）。どのダイアログもこれを使う（docs/standards/vue-architecture.md）。
  - 開いているかは hidden で表す。Vue の状態で開くものは :hidden で渡す。今の動き（scripts/）が開け閉めするものは、
    はじめの hidden（隠す）だけを渡し、あとは今の動きが要素の hidden を付け外しする
  - 背景を押すと dismiss を出す（今の動きは data-dialog-dismiss を見て閉じる）。persistent なら背景では閉じない
  - variant：fullscreen（画面いっぱい）・inline（パネルの中に重ねる） -->
<template>
  <div
    :id="id"
    :class="['modal', variant ? `modal--${variant}` : null]"
    role="dialog"
    aria-modal="true"
    :aria-labelledby="labelledby"
    :hidden="hidden"
  >
    <div
      class="modal-backdrop"
      :data-dialog-dismiss="persistent ? null : 'true'"
      @click="persistent ? null : emit('dismiss')"
    ></div>
    <div :id="panelId" :class="['modal-panel', panelClass]">
      <slot />
    </div>
  </div>
</template>

<script setup>
defineProps({
  id: { type: String, required: true },
  /** 見出しの id */
  labelledby: { type: String, required: true },
  hidden: { type: Boolean, default: true },
  /** "fullscreen"・"inline" */
  variant: { type: String, default: "" },
  /** 背景を押しても閉じない（必ず入力してもらうダイアログ） */
  persistent: { type: Boolean, default: false },
  /** パネルの id（中身を別にマウントするときのマウント先） */
  panelId: { type: String, default: undefined },
  panelClass: { type: [String, Array], default: undefined }
});
const emit = defineEmits(["dismiss"]);
</script>
