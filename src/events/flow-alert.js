// flow-alert.js: events 画面の知らせ（イベント・日程のパネルの上に出す）の状態です。
// どちらのパネルにも FlowAlert.vue を置き、開いているパネルで見えるようにする。
import { reactive } from "vue";

/** 知らせの種類：エラー（赤）・成功（緑）・注意（黄） */
export const ALERT_TONES = ["error", "success", "warning"];

export const flowAlertState = reactive({ message: "", tone: "error" });

/**
 * 知らせを出します（開いているパネルで見える）。
 * @param {string} message
 * @param {"error" | "success" | "warning"} [tone] 成功は緑、注意（一部だけ失敗など）は黄、エラーは赤
 */
export function showFlowAlert(message, tone = "error") {
  flowAlertState.tone = ALERT_TONES.includes(tone) ? tone : "error";
  flowAlertState.message = message;
}

export function clearFlowAlert() {
  flowAlertState.message = "";
}
