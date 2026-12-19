// render-monitor.js: 扱っている日程の表示の状態（render/events/{eventId}/{scheduleId}）を購読し、そのまま operatorState.renderState に入れます。
// 帯に出す送出の状況（ランプ・オンエア・時刻）は、telop-view.js の telopBand が状態から求める。読み取りは src/services/display-link.js。
import { shallowRef } from "vue";
import { operatorState } from "./operator-state.js";
import { telopControlsState } from "./telop-controls-state.js";
import { activeChannel } from "./telop-view.js";
import { hasActiveDisplaySession } from "./display-monitor.js";
import { watchRenderState } from "../services/display-link.js";
import { normalizeUpdatedAt } from "../lib/operator-format.js";
import { getRenderStatePath } from "../lib/channel-paths.js";
import { error as logDisplayLinkError } from "../lib/display-link-logger.js";

/** 今の時刻（1秒ごと。帯の「何秒前」と、古く見せるかに使う） */
export const renderClock = shallowRef(Date.now());

const run = {
  stop: null,
  /** 購読している場所 */
  path: null,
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

function applyRenderState(value, exists) {
  const hadState = operatorState.renderState != null;
  const sessionActive = operatorState.isDisplaySessionActive === true;
  updateRenderAvailability(exists ? true : hadState && !(sessionActive || hasActiveDisplaySession()) ? false : null);
  const previous = normalizeUpdatedAt(operatorState.renderState?.updatedAt) || 0;
  // 届いたものを、そのまま入れる（名前や質問は、telop-view.js が質問から引く）
  operatorState.renderState = exists ? value || {} : null;
  if ((normalizeUpdatedAt(value?.updatedAt) || 0) > previous) {
    // 帯（TelopBand.vue）の送出の状況を一瞬光らせる
    telopControlsState.flash = true;
    clearTimeout(run.flashTimer);
    run.flashTimer = setTimeout(() => {
      telopControlsState.flash = false;
    }, 800);
  }
  if (!run.ticker) {
    run.ticker = setInterval(() => {
      renderClock.value = Date.now();
    }, 1000);
  }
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
