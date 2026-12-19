// internal-staff.js: イベントの内部スタッフ（GL の応募のうち内部のもの）の読み込みです。
import { get, set, push, serverTimestamp, getGlApplicationsRef, getGlEventConfigRef } from "../../scripts/shared/firebase/client.js";
import { isRegisteredInternalStaff } from "../events/internal-staff-registration-state.js";

/**
 * そのメールの人が、イベントの内部スタッフとして登録されているかを読みます。
 * @param {string} eventId
 * @param {string} email
 */
export async function fetchIsRegisteredInternalStaff(eventId, email) {
  const snapshot = await get(getGlApplicationsRef(eventId));
  return isRegisteredInternalStaff(snapshot.val(), email);
}

/** 内部スタッフとして登録します（GL の応募の1つとして書く） */
export async function registerInternalStaff(eventId, data) {
  await set(push(getGlApplicationsRef(eventId)), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

/** GL の設定に残っているイベントの名前（読めなければ ""） */
export async function fetchGlEventName(eventId) {
  try {
    const value = (await get(getGlEventConfigRef(eventId))).val();
    return value && typeof value === "object" && value.name ? String(value.name) : "";
  } catch {
    // 読む権限が無いこともある
    return "";
  }
}
