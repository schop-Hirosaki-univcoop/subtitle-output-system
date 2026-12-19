// telop-actions.js: 選んだ質問の操作（送出・送出クリア・未回答に戻す・まとめて未回答に戻す）と、通常質問の CSV の書き出しです。
// 質問の状態の置き場所は src/lib/question-list-model.js の addQuestionStatusUpdates が決め、
// 状態と nowShowing は1回の multi-path update でまとめて書く（途中で失敗しても、状態だけが変わったまま残らない）。
import { operatorState, operatorSession } from "./operator-state.js";
import { telopControlsState } from "./telop-controls-state.js";
import { questionListState, setAllChecked, setChecked } from "./question-list-state.js";
import { refreshQuestionList } from "./question-list-controller.js";
import { showToast } from "./toast-state.js";
import { isDisplayOnline } from "./display-monitor.js";
import { applyAssignmentLocally, lockDisplayToSchedule } from "./display-lock.js";
import { resolveNormalScheduleKey } from "./telop-context.js";
import { confirmDialog } from "../events/confirm.js";
import { gasApi } from "../services/gas-api.js";
import { readNowShowing, writeRootUpdates, pickupQuestionExists } from "../services/telop-writes.js";
import {
  resolveActiveChannel,
  resolveScheduleLabel,
  describeChannelAssignment,
  hasChannelMismatch
} from "../lib/operator-channel.js";
import { belongsToChannelEvent, findQuestionForNowShowing, addQuestionStatusUpdates } from "../lib/question-list-model.js";
import { isDisplayAssetMissing } from "../lib/display-status.js";
import { formatOperatorName } from "../lib/operator-format.js";
import {
  createCsvContent,
  buildNormalQuestionCsvRows,
  scheduleKeyParts,
  buildNormalQuestionFilename,
  selectCsvQuestions
} from "../lib/question-csv.js";
import { normalizeScheduleId, getNowShowingPath, buildScheduleKey } from "../../scripts/shared/channel-paths.js";
import { serverTimestamp } from "../../scripts/shared/firebase/client.js";
import { error as logDisplayLinkError } from "../../scripts/shared/display-link-logger.js";

/** 未回答に戻す操作の反映を待っている質問（一覧が読み込み中の印を付ける） */
export const loadingUids = new Set();
/** 反映を待ち始めたときの状態 */
export const loadingUidStates = new Map();

/** 反映を待つ印を、反映が届かなくても消すまでの時間 */
const LOADING_FALLBACK_MS = 5000;

const view = () => ({ state: operatorState, pageContext: operatorSession.pageContext });
const findQuestion = (uid) => operatorState.allQuestions.find((q) => String(q.UID) === uid);

/** 送出先（扱っている日程）。日程は正規化する */
function sendChannel() {
  const { eventId = "", scheduleId = "" } = resolveActiveChannel(view()) || {};
  return { eventId: eventId || "", scheduleId: scheduleId ? normalizeScheduleId(scheduleId) : "" };
}
const channelKeyOf = ({ eventId, scheduleId }) => (eventId && scheduleId ? buildScheduleKey(eventId, scheduleId) : "");

/** ディスプレイとつながっているか（つながっていなければ知らせる） */
function requireDisplay() {
  if (operatorState.renderChannelOnline === false) {
    showToast("ディスプレイの画面との接続が切れています。", "error");
    return false;
  }
  if (!isDisplayOnline()) {
    showToast("ディスプレイが接続されていません。", "error");
    return false;
  }
  return true;
}

/**
 * ディスプレイの日程が、扱っている日程と同じかを確かめます。違えば固定し直し、できなければ知らせる。
 * @returns {Promise<boolean>}
 */
async function ensureChannelAligned() {
  if (isDisplayAssetMissing(operatorState.displayAsset)) {
    showToast("ディスプレイのページ（display.html）が見つからないため送出できません。", "error");
    return false;
  }
  if (!hasChannelMismatch(view())) return true;
  const showMismatch = () => {
    const summary = describeChannelAssignment(view());
    showToast(
      summary ? `ディスプレイは${summary}に固定されています。日程を合わせてから操作してください。` : "ディスプレイのチャンネルが未設定です。先に日程を固定してください。",
      "error"
    );
  };
  const { eventId, scheduleId } = resolveActiveChannel(view());
  const event = String(eventId || "").trim();
  const schedule = normalizeScheduleId(scheduleId || "");
  if (!event || !schedule) {
    showMismatch();
    return false;
  }
  // セッションの日程が扱っている日程と同じなら、届くのを待たずにその割り当てを使う
  const session = operatorState.displaySession || null;
  const assigned = session && typeof session.assignment === "object" ? session.assignment : null;
  const sessionEvent = String(session?.eventId || assigned?.eventId || "").trim();
  const sessionSchedule = normalizeScheduleId(session?.scheduleId || assigned?.scheduleId || "");
  if (sessionEvent === event && sessionSchedule === schedule) {
    const scheduleKey = buildScheduleKey(sessionEvent, sessionSchedule);
    const scheduleLabel = resolveScheduleLabel(view(), scheduleKey, session?.scheduleLabel, sessionSchedule) || sessionSchedule;
    applyAssignmentLocally(
      assigned || { eventId: sessionEvent, scheduleId: sessionSchedule, scheduleLabel, scheduleKey, canonicalScheduleKey: scheduleKey, canonicalScheduleId: sessionSchedule }
    );
    return true;
  }
  const scheduleKey = buildScheduleKey(event, schedule);
  const scheduleLabel = resolveScheduleLabel(view(), scheduleKey, operatorState.activeScheduleLabel, schedule) || schedule;
  try {
    const applied = await lockDisplayToSchedule(event, schedule, scheduleLabel, { silent: true });
    if (!hasChannelMismatch(view()) || applied?.eventId) return true;
  } catch {
    // 下で知らせる
  }
  showMismatch();
  return false;
}

/** 読んでいる間に扱う日程が変わったら、知らせて止める */
function channelStillIs(channel, verb) {
  if (channelKeyOf(sendChannel()) === channelKeyOf(channel)) return true;
  showToast(`チャンネルが変更されたため${verb}を中断しました。`, "warning");
  return false;
}

/** 「送出」：選んでいる質問をディスプレイに出す */
async function display() {
  if (!requireDisplay() || !(await ensureChannelAligned())) return;
  // 送出する質問は、ここで1回だけ読む。以降の await の間にオペレーターが選択を変えても、送出を始めた時点の質問のまま処理する
  const selected = operatorState.selectedRowData;
  if (!selected || selected.isAnswered) return;
  const channel = sendChannel();
  if (!channel.eventId || !channel.scheduleId) {
    showToast("イベントまたは日程が割り当てられていないため送出できません。", "error");
    return;
  }
  const previousNowShowing = await readNowShowing(channel.eventId, channel.scheduleId);
  if (!channelStillIs(channel, "送出")) return;
  try {
    const updates = {};
    const now = serverTimestamp();
    // 1. このイベントで選択中になっているほかの質問の selecting を外す（状態の無い質問に余分なレコードを作らない）
    operatorState.allQuestions
      .filter((q) => String(q.UID) !== selected.uid && q["選択中"] === true && belongsToChannelEvent(q, channel))
      .forEach((q) => addQuestionStatusUpdates(updates, q, channel, { selecting: false, updatedAt: now }));
    // 2. 前に表示していた質問を回答済みにする
    const previous = findQuestionForNowShowing(operatorState.allQuestions, previousNowShowing);
    if (previous) addQuestionStatusUpdates(updates, previous, channel, { selecting: false, answered: true, updatedAt: now });
    // 3. 送出する質問を選択中にする（前の質問と同じ質問を送り直した場合は、こちらが優先される）
    const target = findQuestion(selected.uid) || { UID: selected.uid, ピックアップ: selected.isPickup === true };
    addQuestionStatusUpdates(updates, target, channel, { selecting: true, answered: false, updatedAt: now });
    // 書き込む直前にチャンネルを確かめる（ここで止めても、まだ何も書いていない）
    if (!channelStillIs(channel, "送出")) return;
    // nowShowing は uid だけを書く（名前や質問は uid から引ける）
    updates[`${getNowShowingPath(channel.eventId, channel.scheduleId)}/uid`] = selected.uid;
    await writeRootUpdates(updates);
    operatorState.lastDisplayedUid = selected.uid;
    gasApi.logAction("DISPLAY", `RN: ${selected.name}`);
    showToast(`「${formatOperatorName(selected.name) || selected.name}」の質問を送出しました。`, "success");
  } catch (error) {
    logDisplayLinkError("Failed to send nowShowing payload", error);
    showToast("送出処理中にエラーが発生しました: " + error.message, "error");
  }
}

/**
 * 表示中（nowShowing）が指していた質問。一覧に無い場合（読み込み前・別のイベントなど）は、
 * questions/pickup にあるかで Pick Up Question かを決め、uid だけの質問として返す（置き場所はチャンネルの日程になる）。
 */
async function resolvePreviousQuestion(nowShowing) {
  const found = findQuestionForNowShowing(operatorState.allQuestions, nowShowing);
  if (found) return found;
  const uid = String(nowShowing?.uid ?? "").trim();
  if (!uid) return null;
  let isPickup = nowShowing?.pickup === true;
  try {
    isPickup = isPickup || (await pickupQuestionExists(uid));
  } catch (error) {
    console.warn(`[clearNowShowing] Failed to check pickup question for UID: ${uid}`, error);
  }
  return { UID: uid, ピックアップ: isPickup };
}

/** 「送出クリア」：表示をやめ、表示していた質問を回答済みにする */
async function clear() {
  if (!requireDisplay() || !(await ensureChannelAligned())) return;
  const channel = sendChannel();
  if (!channel.eventId || !channel.scheduleId) {
    showToast("イベントまたは日程が割り当てられていないため送出をクリアできません。", "error");
    return;
  }
  const previousNowShowing = await readNowShowing(channel.eventId, channel.scheduleId);
  if (!channelStillIs(channel, "送出クリア")) return;
  try {
    const updates = {};
    const now = serverTimestamp();
    // 1. このイベントで選択中の質問の selecting を外す
    operatorState.allQuestions
      .filter((q) => q["選択中"] === true && belongsToChannelEvent(q, channel))
      .forEach((q) => addQuestionStatusUpdates(updates, q, channel, { selecting: false, updatedAt: now }));
    // 2. 表示していた質問を回答済みにする
    const previous = await resolvePreviousQuestion(previousNowShowing);
    if (previous) addQuestionStatusUpdates(updates, previous, channel, { selecting: false, answered: true, updatedAt: now });
    if (!channelStillIs(channel, "送出クリア")) return;
    // クリアは uid を空にする
    updates[`${getNowShowingPath(channel.eventId, channel.scheduleId)}/uid`] = "";
    await writeRootUpdates(updates);
    gasApi.logAction("CLEAR");
    showToast("送出をクリアしました。", "success");
  } catch (error) {
    logDisplayLinkError("Failed to clear nowShowing payload", error);
    showToast("送出クリア中にエラーが発生しました: " + error.message, "error");
  }
}

/**
 * 質問を未回答に戻します（1回で書く）。反映を待つ間は読み込み中の印を出し、反映が届くと一覧が外す
 * （届かなくても LOADING_FALLBACK_MS 後に外す）。
 * @returns {Promise<boolean>} 書き込めたら true
 */
async function revertToUnanswered(questions) {
  if (!questions.length) {
    showToast("更新対象の質問が見つかりませんでした。", "error");
    return false;
  }
  const channel = sendChannel();
  const uids = questions.map((q) => String(q.UID));
  const clearLoading = () => {
    uids.forEach((uid) => {
      loadingUids.delete(uid);
      loadingUidStates.delete(uid);
    });
    refreshQuestionList();
  };
  questions.forEach((q) => {
    loadingUids.add(String(q.UID));
    loadingUidStates.set(String(q.UID), { expectedAnswered: false, previousAnswered: !!q["回答済"] });
  });
  refreshQuestionList();
  const updates = {};
  const now = serverTimestamp();
  questions.forEach((q) => addQuestionStatusUpdates(updates, q, channel, { answered: false, updatedAt: now }));
  try {
    await writeRootUpdates(updates);
    setTimeout(() => {
      if (uids.some((uid) => loadingUids.has(uid))) clearLoading();
    }, LOADING_FALLBACK_MS);
    return true;
  } catch (error) {
    console.error("Failed to revert questions to unanswered", error);
    clearLoading();
    showToast("未回答への戻し中にエラーが発生しました。", "error");
    return false;
  }
}

/** 「未回答へ戻す」：選んでいる回答済みの質問を（確かめてから）未回答にする */
async function unanswer() {
  if (!requireDisplay() || !(await ensureChannelAligned())) return;
  const selected = operatorState.selectedRowData;
  if (!selected?.isAnswered) return;
  const displayLabel = formatOperatorName(selected.name) || selected.name;
  const confirmed = await confirmDialog({
    title: "質問を未回答へ戻す",
    description: `「${displayLabel}」の質問を「未回答」に戻します。よろしいですか？`,
    confirmLabel: "未回答に戻す",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed) return;
  const question = findQuestion(selected.uid) || { UID: selected.uid, ピックアップ: selected.isPickup === true, 回答済: true };
  if (await revertToUnanswered([question])) gasApi.logAction("UNANSWER", `UID: ${selected.uid}, RN: ${displayLabel}`);
}

/** 「選択項目を未回答へ戻す」：チェックした質問のうち回答済みのものを（確かめてから）未回答にする */
async function batchUnanswer() {
  if (!requireDisplay() || !(await ensureChannelAligned())) return;
  const checkedUids = [...questionListState.checkedUids];
  if (!checkedUids.length) return;
  const questions = checkedUids.map(findQuestion).filter((item) => Boolean(item?.["回答済"]));
  if (!questions.length) {
    showToast("選択された質問の中に、未回答に戻す対象（回答済みの質問）がありません。", "warning");
    return;
  }
  const confirmed = await confirmDialog({
    title: "一括で未回答に戻す",
    description: `${questions.length}件の質問を「未回答」に戻します。よろしいですか？`,
    confirmLabel: "未回答に戻す",
    cancelLabel: "キャンセル",
    tone: "danger"
  });
  if (!confirmed || !(await revertToUnanswered(questions))) return;
  gasApi.logAction("BATCH_UNANSWER", `Count: ${questions.length}`);
  checkedUids.forEach((uid) => setChecked(uid, false));
}

// --- CSV --------------------------------------------------------------------------

/** CSV を BOM 付きの UTF-8 で落とします */
function downloadCsv(filename, rows) {
  const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), new TextEncoder().encode(createCsvContent(rows))], {
    type: "text/csv;charset=utf-8;"
  });
  const url = URL.createObjectURL(blob);
  const anchor = Object.assign(document.createElement("a"), { href: url, download: filename });
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** 通常質問の CSV（範囲は帯の「日程」「イベント全体」） */
function exportNormalQuestionsCsv(answered) {
  const scope = telopControlsState.exportScope === "event" ? "event" : "schedule";
  const scheduleKey = resolveNormalScheduleKey();
  const parts = scheduleKeyParts(scheduleKey, operatorState.scheduleMetadata);
  const eventId = String(operatorState.activeEventId || "").trim() || parts.eventId;
  if (scope === "event" && !eventId) {
    showToast("イベントが選択されていないため出力できません。", "error");
    return;
  }
  if (scope === "schedule" && !scheduleKey) {
    showToast("日程が選択されていないため出力できません。", "error");
    return;
  }
  const questions = selectCsvQuestions(operatorState.allQuestions, { scope, eventId, scheduleKey, answered });
  if (!questions.length) {
    showToast("出力対象の通常質問がありません。", "warning");
    return;
  }
  const filename = buildNormalQuestionFilename({
    scope,
    answered,
    eventId: scope === "event" ? eventId : parts.eventId || eventId,
    scheduleId: scope === "event" ? "all" : parts.scheduleId || scheduleKey
  });
  downloadCsv(filename, buildNormalQuestionCsvRows(questions));
}

/** 帯・操作のバー・全選択（telop-controls-state.js）に渡す操作 */
export const telopActions = {
  display: () => void display(),
  clear: () => void clear(),
  unanswer: () => void unanswer(),
  batchUnanswer: () => void batchUnanswer(),
  selectAll: (checked) => setAllChecked(Boolean(checked)),
  exportUnanswered: () => exportNormalQuestionsCsv(false),
  exportAnswered: () => exportNormalQuestionsCsv(true)
};
