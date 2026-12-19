<!-- AppDialogs.vue: events の画面とテロップ操作のダイアログ。テロップ操作のもの（Pick Up の追加・右サイドテロップ）は、まだ別の Vue のアプリとして src/operator/mount.js がマウントする -->
<template>
  <EventDialog />

  <!-- Vue: PickupAddDialog.vue -->
  <div id="op-pickup-add-dialog-root" class="vue-contents"></div>

  <!-- Vue: SideTelopDialog.vue -->
  <div id="side-telop-dialog-root" class="vue-contents"></div>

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
  <!-- テロップ操作の知らせ（トースト）。中身は ToastStack.vue（src/mount-toasts.js がマウントする） -->
  <div id="op-toast-root" class="vue-contents"></div>
</template>

<script setup>
import { provide } from "vue";
import EventDialog from "../EventDialog.vue";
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
