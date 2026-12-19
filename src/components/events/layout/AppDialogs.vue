<!-- AppDialogs.vue: events の画面とテロップ操作のダイアログ -->
<template>
  <EventDialog />

  <!-- Pick Up Question の追加・右サイドテロップの文言 -->
  <PickupAddDialog />
  <SideTelopDialog />

  <!-- GL リストの内部スタッフの追加・編集 -->
  <GlInternalStaffDialog />
  <KeyboardHelpDialog />

  <BaseDialog id="flow-schedule-dialog" managed labelledby="flow-schedule-dialog-title" @dismiss="scheduleDialogActions.close()">
    <ScheduleDialogForm />
  </BaseDialog>

  <!-- 背景を押しても閉じない（どうするかを選んでもらう） -->
  <BaseDialog id="flow-schedule-conflict-dialog" managed persistent labelledby="flow-schedule-conflict-title">
    <ScheduleConflictForm />
  </BaseDialog>

  <div
    id="flow-schedule-consensus-toast"
    class="flow-consensus-toast"
    role="status"
    aria-live="assertive"
    :hidden="!consensusToast.visible"
  >
    <ScheduleConsensusToast />
  </div>

  <BaseDialog id="flow-fullscreen-dialog" managed labelledby="flow-fullscreen-dialog-title" @dismiss="closeDialog('flow-fullscreen-dialog')">
    <div class="modal-header">
      <h2 id="flow-fullscreen-dialog-title">表示モードを選択</h2>
    </div>
    <div class="modal-body">
      <p class="modal-helper">ログインが完了しました。フルスクリーンで続けますか？</p>
      <p class="modal-helper">選んだ表示は、次回から確認せずに使います。ヘッダーの「フルスクリーン」（<kbd>F</kbd>）でいつでも切り替えられ、切り替えたものも次回に使います。</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-primary" id="flow-fullscreen-enter-button" data-autofocus="true" @click="chooseFullscreen()">フルスクリーンで続行 <kbd>F</kbd></button>
      <button type="button" class="btn btn-ghost" id="flow-fullscreen-stay-button" @click="chooseNormal()">通常表示のまま <kbd>N</kbd></button>
    </div>
  </BaseDialog>


  <PrintDialog />

  <!-- 中身は ConfirmDialogContent.vue（src/mount-confirm-dialog.js がマウントする） -->
  <BaseDialog id="flow-confirm-dialog" managed labelledby="flow-confirm-dialog-title" @dismiss="resolveConfirm(false)">
    <ConfirmDialogContent />
  </BaseDialog>

  <!-- 中身は InternalStaffRegistrationForm.vue（mount-shell.js がマウントする） -->
  <BaseDialog id="flow-internal-staff-registration-dialog" managed labelledby="flow-internal-staff-registration-dialog-title" persistent panel-class="modal-panel--large">
    <InternalStaffRegistrationForm />
  </BaseDialog>
  <!-- テロップ操作の知らせ（トースト） -->
  <ToastStack />
</template>

<script setup>
import { provide } from "vue";
import EventDialog from "../EventDialog.vue";
import PickupAddDialog from "../../operator/PickupAddDialog.vue";
import SideTelopDialog from "../../operator/SideTelopDialog.vue";
import ToastStack from "../../operator/ToastStack.vue";
import KeyboardHelpDialog from "../KeyboardHelpDialog.vue";
import ConfirmDialogContent from "../../ConfirmDialogContent.vue";
import InternalStaffRegistrationForm from "../InternalStaffRegistrationForm.vue";
import { CONFIRM_DIALOG_KEY } from "../../../shared/confirm-dialog-state.js";
import { confirmDialogBinding, resolveConfirm } from "../../../events/confirm.js";
import PrintDialog from "../PrintDialog.vue";
import { chooseFullscreen, chooseNormal } from "../../../events/fullscreen.js";
import { closeDialog } from "../../../events/dialog-state.js";
import GlInternalStaffDialog from "../GlInternalStaffDialog.vue";
import ScheduleConflictForm from "../ScheduleConflictForm.vue";
import ScheduleConsensusToast from "../ScheduleConsensusToast.vue";
import { consensusToastState as consensusToast } from "../../../events/consensus-toast-state.js";
import ScheduleDialogForm from "../ScheduleDialogForm.vue";
import { useScheduleDialogActions } from "../../../events/schedule-dialog-state.js";

const scheduleDialogActions = useScheduleDialogActions();
provide(CONFIRM_DIALOG_KEY, confirmDialogBinding);
import BaseDialog from "../../BaseDialog.vue";
</script>

<style scoped>
.flow-consensus-toast{
  position:fixed;
  inset:auto auto 15% 50%;
  transform:translateX(-50%);
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  max-width:min(90vw, 32rem);
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  background:rgba(9,16,28,.9);
  border:0.0625rem solid rgba(30,200,255,.45);
  box-shadow:0 1rem 4rem rgba(0,0,0,.45);
  color:var(--txt);
  font-size:0.875rem;
  font-weight:600;
  letter-spacing:0.0078125em;
  text-align:center;
  pointer-events:none;
  /* hidden を付け外しするだけで、現れる・消える動きが付く（消えるときは、動きが終わってから display:none になる） */
  transition:opacity 160ms ease, transform 160ms ease, display 160ms allow-discrete;
  z-index:1200;
}
.flow-consensus-toast[hidden]{
  opacity:0;
  transform:translateX(-50%) scale(.97);
}
@starting-style  {
  .flow-consensus-toast{
      opacity:0;
      transform:translateX(-50%) scale(.97);
    }
}
</style>
