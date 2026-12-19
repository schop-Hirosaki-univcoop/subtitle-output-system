// internal-staff-registration.js: イベントを確定した人が、そのイベントの内部スタッフに登録されていなければ、登録のダイアログを出します。
// 中身は InternalStaffRegistrationForm.vue、入力の確かめは internal-staff-registration-state.js。
import { effectScope, onScopeDispose, watch } from "vue";
import { ensureString } from "../../scripts/shared/text.js";
import { normalizeFacultyList } from "../lib/gl-faculty-utils.js";
import { fetchIsRegisteredInternalStaff, registerInternalStaff, fetchGlEventName } from "../services/internal-staff.js";
import { watchFacultyCatalog } from "../services/faculty-catalog.js";
import { authState } from "./auth-state.js";
import { selectionState } from "./selection-state.js";
import { openDialog, closeDialog } from "./dialog-state.js";
import { showFlowAlert } from "./flow-alert.js";
import {
  internalStaffRegistrationState,
  prepareInternalStaffRegistration,
  buildInternalStaffRegistration
} from "./internal-staff-registration-state.js";

const DIALOG_ID = "flow-internal-staff-registration-dialog";

/** 登録できるイベントの名前。イベントの一覧に無ければ GL の設定から読み、読めなければイベントの ID にする */
async function eventName(eventId) {
  const found = selectionState.events.find((event) => ensureString(event.id) === eventId);
  if (found) return ensureString(found.name) || eventId;
  return (await fetchGlEventName(eventId)) || eventId;
}

/** 登録のダイアログを開く */
export async function showInternalStaffRegistration(user, eventIds = []) {
  const events = await Promise.all(eventIds.map(async (id) => ({ id, name: await eventName(id) })));
  prepareInternalStaffRegistration({ events, user });
  openDialog(DIALOG_ID);
}

/**
 * ログインしている人が、確定したイベントの内部スタッフに登録されていなければ、登録のダイアログを開く。
 * 読めなくても、イベントの確定はそのまま続ける。
 */
export function promptInternalStaffRegistration(eventId) {
  const user = authState.user;
  const email = ensureString(user?.email).trim();
  if (!user || !email || !ensureString(eventId).trim()) return;
  fetchIsRegisteredInternalStaff(eventId, email)
    .then((registered) => {
      if (!registered && authState.user === user) return showInternalStaffRegistration(user, [eventId]);
    })
    .catch((error) => console.warn("内部スタッフの登録を確かめられませんでした", error));
}

/** ダイアログの「登録する」 */
export async function submitInternalStaffRegistration() {
  const state = internalStaffRegistrationState;
  if (state.busy) return;
  const result = buildInternalStaffRegistration(state);
  if (result.error) {
    state.error = result.error;
    document.getElementById(`flow-internal-staff-${result.focus}`)?.focus();
    return;
  }
  state.busy = true;
  state.error = "";
  try {
    await registerInternalStaff(result.eventId, result.data);
    closeDialog(DIALOG_ID);
    showFlowAlert("内部スタッフとして登録しました。", "success");
  } catch (error) {
    console.error("内部スタッフとして登録できませんでした", error);
    state.error = error?.message || "内部スタッフの登録に失敗しました。";
  } finally {
    state.busy = false;
  }
}

/** 登録のダイアログの学部の一覧を、共通の学部・学科の一覧に合わせ続ける（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initInternalStaffRegistration() {
  const scope = effectScope(true);
  scope.run(() => {
    let stop = null;
    watch(
      () => Boolean(authState.user),
      (signedIn) => {
        if (!signedIn || stop) return;
        stop = watchFacultyCatalog(
          (raw) => {
            internalStaffRegistrationState.faculties = normalizeFacultyList(raw);
          },
          (error) => console.warn("学部・学科の一覧を読めませんでした", error)
        );
      },
      { immediate: true }
    );
    onScopeDispose(() => stop?.());
  });
  return () => scope.stop();
}
