// internal-staff.js: イベントの内部スタッフ（GL の応募のうち内部のもの）の読み込みです。
import { get, getGlApplicationsRef } from "../../scripts/shared/firebase/client.js";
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
