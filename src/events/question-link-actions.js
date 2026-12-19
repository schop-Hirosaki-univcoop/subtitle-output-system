// question-link-actions.js: 日程のパネルの「質問フォームのURLをコピー」です。
import { buildQuestionFormUrl } from "../../scripts/shared/question-links.js";
import { ensureScheduleToken } from "../services/question-links.js";
import { schedulesPanelState } from "./schedules-panel-state.js";
import { selectionState, selectedSchedule } from "./selection-state.js";
import { showFlowAlert } from "./flow-alert.js";

const COPIED_MS = 2000;
let copiedTimer = 0;

/**
 * クリップボードに書きます。URL は token の発行（DB の読み書き）を待ってから決まるが、
 * Safari は await を挟むと書き込みの許可が切れるので、ClipboardItem に「あとで決まる中身」を渡して、押した直後に書き始める。
 * @param {Promise<string>} textPromise
 */
async function writeClipboard(textPromise) {
  const clipboard = navigator.clipboard;
  if (clipboard && typeof clipboard.write === "function" && typeof ClipboardItem === "function") {
    await clipboard.write([
      new ClipboardItem({ "text/plain": textPromise.then((text) => new Blob([text], { type: "text/plain" })) })
    ]);
    return;
  }
  if (clipboard && typeof clipboard.writeText === "function") {
    await clipboard.writeText(await textPromise);
    return;
  }
  throw new Error("Clipboard API is not available");
}

/** 選んでいる日程の質問フォームの URL をコピーし、ボタンの文字を2秒だけ「コピーしました」にする */
export async function copySelectedScheduleQuestionLink() {
  const linkCopy = schedulesPanelState.linkCopy;
  if (linkCopy.busy) return;
  const schedule = selectedSchedule.value;
  const eventId = selectionState.selectedEventId;
  if (!schedule || !eventId) {
    showFlowAlert("日程を選択してください。");
    return;
  }
  linkCopy.busy = true;
  const urlPromise = ensureScheduleToken(eventId, schedule.id).then((token) => buildQuestionFormUrl(window.location.href, token));
  try {
    await writeClipboard(urlPromise);
    linkCopy.copied = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      linkCopy.copied = false;
    }, COPIED_MS);
  } catch (error) {
    let url = "";
    try {
      url = await urlPromise;
    } catch (tokenError) {
      console.error("質問フォームのURLを発行できませんでした", tokenError);
      showFlowAlert(tokenError?.message || "質問フォームのURLを発行できませんでした。");
      return;
    }
    // リンクは発行できたが、クリップボードに書けなかった。手でコピーできるよう出す
    console.error("質問フォームのURLをコピーできませんでした", error);
    showFlowAlert(`クリップボードにコピーできませんでした。次のURLを手でコピーしてください: ${url}`);
  } finally {
    linkCopy.busy = false;
  }
}
