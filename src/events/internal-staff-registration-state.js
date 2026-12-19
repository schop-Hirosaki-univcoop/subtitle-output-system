// internal-staff-registration-state.js: 初めてログインした人の「内部スタッフ登録」のダイアログ（InternalStaffRegistrationForm.vue）の状態です。
// 開くのと保存は EventAdminApp（showInternalStaffRegistrationModal・submitInternalStaffRegistration）が行います。
// 入力の確かめと保存する形づくりは下の関数で行い、学部の下の所属は academic-path.js、項目の確かめは GL リストの内部スタッフと同じ関数を使う。
import { reactive, inject } from "vue";
import { emptyInternalStaffForm, validateInternalStaffForm } from "./gl-internal-staff-state.js";
import { ensureString } from "../../scripts/shared/text.js";

export const INTERNAL_STAFF_REGISTRATION_KEY = Symbol("internal-staff-registration-actions");

/** 内部スタッフの登録のダイアログの操作（submit）。src/events/mount.js が渡す */
export function useInternalStaffRegistrationActions() {
  return inject(INTERNAL_STAFF_REGISTRATION_KEY);
}


const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const internalStaffRegistrationState = reactive({
  /** 登録できるイベント（{ id, name }） */
  events: [],
  eventId: "",
  form: emptyInternalStaffForm(),
  /** 学部の一覧（normalizeFacultyList の形） */
  faculties: [],
  error: "",
  busy: false
});

/**
 * ダイアログを開く前に、中身を入れ直します。イベントが1つだけなら、それを選んでおく。
 * @param {{ events: Array<{ id: string, name: string }>, user?: { displayName?: string, email?: string } }} options
 */
export function prepareInternalStaffRegistration({ events = [], user = {} } = {}) {
  const form = emptyInternalStaffForm();
  form.name = ensureString(user?.displayName);
  form.email = ensureString(user?.email);
  internalStaffRegistrationState.events = events;
  internalStaffRegistrationState.eventId = events.length === 1 ? events[0].id : "";
  internalStaffRegistrationState.form = form;
  internalStaffRegistrationState.error = "";
  internalStaffRegistrationState.busy = false;
}

/**
 * 入力を確かめて、保存する形（glIntake の applications に入れる中身）にします。
 * 足りなければ { error, focus }（focus は直す欄の id の flow-internal-staff- のあと）を返す。
 * 作った日時・更新した日時は、保存する側で足す。
 * @returns {{ eventId: string, data: object } | { error: string, focus: string }}
 */
export function buildInternalStaffRegistration({ eventId, form }) {
  const selectedEventId = ensureString(eventId);
  if (!selectedEventId) return { error: "イベントを選択してください。", focus: "event-select" };
  if (!ensureString(form.name)) return { error: "氏名を入力してください。", focus: "name" };
  const email = ensureString(form.email);
  if (!email) return { error: "メールアドレスを入力してください。", focus: "email" };
  if (!EMAIL_PATTERN.test(email)) return { error: "有効なメールアドレスを入力してください。", focus: "email" };
  const result = validateInternalStaffForm({ ...form, shifts: {} });
  if (result.error) return result;
  const { shifts: _shifts, ...fields } = result.data;
  // 空の項目は保存しない
  const data = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ""));
  return {
    eventId: selectedEventId,
    data: {
      ...data,
      shifts: { __default__: true },
      sourceType: "internal",
      eventId: selectedEventId,
      slug: selectedEventId
    }
  };
}

/**
 * そのメールの人が、内部スタッフ（sourceType が internal の応募）として登録されているか。大文字と小文字は区別しない
 * @param {Record<string, { email?: string, sourceType?: string }> | null} applications glIntake/applications/{eventId}
 * @param {string} email
 */
export function isRegisteredInternalStaff(applications, email) {
  const target = ensureString(email).trim().toLowerCase();
  if (!target || !applications || typeof applications !== "object") return false;
  return Object.values(applications).some(
    (application) =>
      application &&
      typeof application === "object" &&
      ensureString(application.sourceType).trim() === "internal" &&
      ensureString(application.email).trim().toLowerCase() === target
  );
}
