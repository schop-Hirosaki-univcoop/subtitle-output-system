// render-monitor.js: 扱っている日程の表示の状態（render/events/{eventId}/{scheduleId}）を購読し、帯の送出の状況に出します。
// 読み取りは src/services/display-link.js、帯に出す形は src/lib/now-showing.js。
import { operatorState } from "./operator-state.js";
import { telopControlsState } from "./telop-controls-state.js";
import { activeChannel } from "./telop-view.js";
import { enabledDictionaryEntries } from "./dictionary.js";
import { hasActiveDisplaySession } from "./display-monitor.js";
import { refreshQuestionList } from "./question-list-controller.js";
import { watchRenderState } from "../services/display-link.js";
import { lampOf, normalizeNowShowing, areNowShowingEqual, nowShowingSummary } from "../lib/now-showing.js";
import { formatRelative, normalizeUpdatedAt } from "../lib/operator-format.js";
import { getRenderStatePath } from "../../scripts/shared/channel-paths.js";
import { error as logDisplayLinkError } from "../../scripts/shared/display-link-logger.js";

/** 更新が無いと、帯のランプを少し古く見せるまでの時間 */
const STALE_AFTER_MS = 30_000;

const run = {
  stop: null,
  /** 購読している場所 */
  path: null,
  lastUpdatedAt: 0,
  ticker: 0,
  flashTimer: 0
};

/**
 * ディスプレイの画面との接続（render の購読）を、状態に入れます。
 * セッションがあるのに読めなかったときは「分からない」（null）にする。
 * @param {boolean | null | undefined} status
 */
export function updateRenderAvailability(status) {
  const sessionActive = operatorState.isDisplaySessionActive === true;
  let normalized = status === true ? true : status === false ? false : null;
  if (normalized === false && (sessionActive || hasActiveDisplaySession())) normalized = null;
  if (operatorState.renderChannelOnline !== normalized) operatorState.renderChannelOnline = normalized;
}

/** 帯の「最後に更新した時刻（何秒前）」と、古く見せるか */
function redrawUpdatedAt() {
  const at = run.lastUpdatedAt;
  telopControlsState.updated = at ? `${new Date(at).toLocaleTimeString("ja-JP", { hour12: false })}（${formatRelative(at)}）` : "—";
  const age = at ? Date.now() - at : 0;
  telopControlsState.stale = Boolean(at) && Number.isFinite(age) && age >= STALE_AFTER_MS;
}

/** 帯の「オンエア」の題と質問を書き直します（辞書が変わったときも呼ぶ） */
export function refreshRenderSummary() {
  Object.assign(telopControlsState, nowShowingSummary(operatorState.renderState?.nowShowing || null, enabledDictionaryEntries.value));
}

function applyRenderState(value, exists) {
  const hadState = operatorState.renderState != null;
  const sessionActive = operatorState.isDisplaySessionActive === true;
  updateRenderAvailability(exists ? true : hadState && !(sessionActive || hasActiveDisplaySession()) ? false : null);
  const data = value || {};
  Object.assign(telopControlsState, lampOf(data.phase));

  const updatedAt = normalizeUpdatedAt(data.updatedAt) || 0;
  const previous = run.lastUpdatedAt || 0;
  run.lastUpdatedAt = updatedAt;
  if (updatedAt > previous) {
    // 帯（TelopBand.vue）の送出の状況を一瞬光らせる
    telopControlsState.flash = true;
    clearTimeout(run.flashTimer);
    run.flashTimer = setTimeout(() => {
      telopControlsState.flash = false;
    }, 800);
  }
  if (!run.ticker) run.ticker = setInterval(redrawUpdatedAt, 1000);
  redrawUpdatedAt();

  // phase が hidden でも nowShowing は最新の値を使い、送出クリア（nowShowing: null）を受け取ったときだけ強調などを戻す
  const previousNow = operatorState.renderState?.nowShowing || null;
  const now = normalizeNowShowing(data.nowShowing || null, {
    questionsByUid: operatorState.questionsByUid,
    allQuestions: operatorState.allQuestions
  });
  operatorState.renderState = exists ? { ...data, nowShowing: now } : null;
  Object.assign(telopControlsState, nowShowingSummary(now, enabledDictionaryEntries.value));
  if (!areNowShowingEqual(previousNow, now)) refreshQuestionList();
}

function stopSubscription() {
  run.stop?.();
  run.stop = null;
  run.path = null;
}

/**
 * 扱っている日程が変わっていれば、表示の状態の購読を付け替えます。
 * @returns {boolean} 付け替えたか（同じ日程なら false）
 */
export function followRenderChannel() {
  const { eventId, scheduleId } = activeChannel.value;
  let path = null;
  try {
    path = eventId && String(eventId).trim() ? getRenderStatePath(eventId, scheduleId) : null;
  } catch (error) {
    console.error("Failed to get render state path:", error);
  }
  if (!path) {
    stopSubscription();
    updateRenderAvailability(null);
    return false;
  }
  if (run.path === path && run.stop) return false;
  stopSubscription();
  run.path = path;
  updateRenderAvailability(null);
  run.stop = watchRenderState(eventId, scheduleId, applyRenderState, (error) => logDisplayLinkError("Render state monitor error", error));
  return true;
}

/** 購読とタイマーを止めます（ログアウトのとき） */
export function stopRenderMonitor() {
  stopSubscription();
  clearInterval(run.ticker);
  run.ticker = 0;
}
