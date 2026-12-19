// display-assignment.js: ディスプレイの割り当て（render/events/{eventId}/activeSchedule。GAS だけが書く）の購読と、割り当ての依頼です。
import { onValue, getActiveScheduleRef } from "../../scripts/shared/firebase/client.js";
import {
  parseActiveSchedule,
  parseLockResponse,
  isLegacyLockedByOtherError,
  isDisplayUnavailableError
} from "../../scripts/shared/schedule-conflict.js";
import { GAS_ACTIONS } from "../../scripts/shared/gas-actions.js";

/**
 * イベントのディスプレイの割り当てを購読します。止める関数を返す。
 * @param {string} eventId
 * @param {(assignment: import("../../scripts/shared/schedule-conflict.js").ActiveSchedule | null) => void} onChange
 */
export function watchDisplayAssignment(eventId, onChange) {
  try {
    return onValue(
      getActiveScheduleRef(eventId),
      (snapshot) => onChange(parseActiveSchedule(snapshot.exists() ? snapshot.val() : null)),
      (error) => console.error("ディスプレイの割り当てを購読できませんでした", error)
    );
  } catch (error) {
    console.error("ディスプレイの割り当てを購読できませんでした", error);
    return () => {};
  }
}

/**
 * ディスプレイの割り当てを、その日程にするよう GAS に頼みます。知っている今の割り当てを一緒に送り、GAS は一致したときだけ書き換える。
 * @param {{ apiPost: (payload: object) => Promise<any> }} api
 * @param {{ eventId: string, scheduleId: string, scheduleLabel: string, operatorName: string, expectedScheduleKey: string }} request
 * @returns {Promise<{ result: "ok" | "conflict" | "no-display" | "error", assignment?: object | null }>}
 *   conflict：ほかの人が先に変えていた（assignment に最新の割り当て。無ければ購読で届く）
 */
export async function claimDisplaySchedule(api, request) {
  try {
    const parsed = parseLockResponse(await api.apiPost({ action: GAS_ACTIONS.LOCK_DISPLAY_SCHEDULE, ...request }));
    return { result: parsed.ok ? "ok" : "conflict", assignment: parsed.assignment };
  } catch (error) {
    if (isDisplayUnavailableError(error)) return { result: "no-display" };
    // GAS が古い版のとき。割り当ては購読で届いているはず
    if (isLegacyLockedByOtherError(error)) return { result: "conflict" };
    console.error("ディスプレイの日程を設定できませんでした", error);
    return { result: "error" };
  }
}
