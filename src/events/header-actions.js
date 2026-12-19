// header-actions.js: ヘッダーとサイドバーの操作です（バックアップ・復元・表示URLのコピー・キーボード操作の一覧）。
import { ensureString } from "../../scripts/shared/text.js";
import { GAS_ACTIONS } from "../../scripts/shared/gas-actions.js";
import { eventsApi } from "../services/gas-api.js";
import { getDisplayUrlForEvent } from "../services/display-key.js";
import { shellState } from "./shell-state.js";
import { selectionState } from "./selection-state.js";
import { openDialog } from "./dialog-state.js";
import { confirmDialog } from "./confirm.js";
import { copyText } from "./clipboard.js";
import { showFlowAlert } from "./flow-alert.js";

const COPY_RESULT_MS = 3200;

/** バックアップの日時を、日本時間の文にする */
export function formatBackupTimestamp(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return date.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
  } catch {
    return date.toISOString();
  }
}

const errorDetail = (error) => (error && typeof error === "object" && "message" in error ? error.message : "");
const busy = () => shellState.header.backupBusy || shellState.header.restoreBusy;

/** いまのデータベースのバックアップを作る（GAS） */
export async function backupDatabase() {
  if (busy()) return;
  shellState.header.backupBusy = true;
  try {
    const timestamp = formatBackupTimestamp((await eventsApi.apiPost({ action: GAS_ACTIONS.BACKUP_REALTIME_DATABASE }))?.timestamp);
    showFlowAlert(timestamp ? `最新のバックアップを作成しました（${timestamp}）。` : "最新のバックアップを作成しました。", "success");
  } catch (error) {
    console.error("バックアップできませんでした", error);
    const detail = errorDetail(error);
    showFlowAlert(detail ? `バックアップに失敗しました: ${detail}` : "バックアップに失敗しました。時間をおいて再度お試しください。");
  } finally {
    shellState.header.backupBusy = false;
  }
}

/**
 * 確かめてから、最新のバックアップでデータベースを上書きする（GAS。権限のある人だけ）。
 * @param {() => Promise<unknown>} reloadEvents 戻したあとでイベントの一覧を読み直す
 */
export async function restoreDatabase(reloadEvents) {
  if (busy()) return;
  const confirmed = await confirmDialog({
    title: "バックアップを復元",
    description: "最新のバックアップでRealtime Databaseを上書きします。現在のデータは失われますがよろしいですか？",
    confirmLabel: "復元する",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed) return;
  shellState.header.restoreBusy = true;
  try {
    const timestamp = formatBackupTimestamp((await eventsApi.apiPost({ action: GAS_ACTIONS.RESTORE_REALTIME_DATABASE }))?.timestamp);
    showFlowAlert(timestamp ? `バックアップ（${timestamp}）を復元しました。` : "バックアップを復元しました。", "success");
    await reloadEvents();
  } catch (error) {
    console.error("復元できませんでした", error);
    const detail = errorDetail(error);
    showFlowAlert(detail ? `復元に失敗しました: ${detail}` : "復元に失敗しました。時間をおいて再度お試しください。");
  } finally {
    shellState.header.restoreBusy = false;
  }
}

let copyTimer = 0;
let copying = false;

/** 表示URLのコピーの結果を、サイドバーのボタンに出す（3.2秒で元に戻す） */
function announceCopy(success, url = "") {
  clearTimeout(copyTimer);
  shellState.copyResult = success ? "success" : "error";
  shellState.copyResultMessage = success
    ? "ディスプレイURLをコピーしました。"
    : url
      ? `コピーに失敗しました。URL: ${url}`
      : "コピーに失敗しました。";
  copyTimer = setTimeout(() => {
    shellState.copyResult = "idle";
    shellState.copyResultMessage = "";
  }, COPY_RESULT_MS);
}

/** 選んでいるイベントのディスプレイの URL（合言葉つき）をコピーする */
export async function copyDisplayUrl() {
  if (copying) return;
  const eventId = ensureString(selectionState.selectedEventId);
  if (!eventId) {
    announceCopy(false);
    return;
  }
  copying = true;
  try {
    let url = "";
    try {
      url = await getDisplayUrlForEvent(eventId);
    } catch (error) {
      console.error("ディスプレイの URL を作れませんでした", error);
    }
    announceCopy(Boolean(url) && (await copyText(url)), url);
  } finally {
    copying = false;
  }
}

/** キーボード操作の一覧を開く（? かヘッダーのボタン） */
export function openKeyboardHelp() {
  openDialog("keyboard-help-dialog");
}
