// telop-context.js: テロップ操作が扱うイベント・日程（文脈）と、質問の絞り込み（質問の種類・ジャンル）です。
// - events の画面で選んでいるもの（src/events/operator-embed.js の operatorContext）を、状態に入れる（applyEventsContext）
// - 扱うイベント・日程を決め直す（updateScheduleContext。決め方は src/lib/schedule-context.js）
// - 扱っている日程に合わせて、購読を付け替える（followActiveChannel）
import { operatorState, operatorSession, questionSources } from "./operator-state.js";
import { telopControlsState } from "./telop-controls-state.js";
import { activeChannel } from "./telop-view.js";
import { refreshQuestionList } from "./question-list-controller.js";
import { followQuestionEvent, startQuestionStatusStream } from "./question-streams.js";
import { followDisplayEvent } from "./display-monitor.js";
import { followRenderChannel } from "./render-monitor.js";
import { followOperatorPresence } from "./operator-presence.js";
import { autoLockDisplaySchedule, evaluateScheduleConflict } from "./display-lock.js";
import { resolveScheduleContext, scheduleContextChanged } from "../lib/schedule-context.js";
import { resolveCurrentScheduleKey, resolveDisplayAssignment, resolveScheduleLabel } from "../lib/operator-channel.js";
import { resolveGenreLabel } from "../lib/operator-format.js";
import { QUESTIONS_SUBTAB_KEY, GENRE_ALL_VALUE } from "../lib/operator-constants.js";
import { ensureString } from "../../scripts/shared/text.js";
import { derivePresenceScheduleKey } from "../../scripts/shared/presence-keys.js";

const SUB_TAB_OPTIONS = new Set(["all", "normal", "puq"]);
const view = () => ({ state: operatorState, pageContext: operatorSession.pageContext });

/** 文脈が何も選ばれていないときの形 */
export function emptyPageContext() {
  return { eventId: "", scheduleId: "", eventName: "", scheduleLabel: "", startAt: "", endAt: "", scheduleKey: "" };
}

// --- 文脈 -------------------------------------------------------------------------

/** 文脈（pageContext）を、状態（選んでいるイベント・日程・確定した日程）に入れます。 */
export function applyContextToState() {
  const context = operatorSession.pageContext || {};
  const confirmed = context.selectionConfirmed === true;
  const scheduleKey = derivePresenceScheduleKey(context.eventId, {
    scheduleKey: context.scheduleKey,
    scheduleId: context.scheduleId,
    scheduleLabel: context.scheduleLabel
  });
  const committedScheduleKey = derivePresenceScheduleKey(context.eventId, {
    scheduleKey: context.committedScheduleKey,
    scheduleId: context.committedScheduleId,
    scheduleLabel: context.committedScheduleLabel
  });
  Object.assign(operatorState, {
    activeEventId: confirmed ? ensureString(context.eventId) : "",
    activeScheduleId: confirmed ? ensureString(context.scheduleId) : "",
    activeEventName: confirmed ? context.eventName || "" : "",
    activeScheduleLabel: confirmed ? context.scheduleLabel || "" : "",
    selectionConfirmed: confirmed,
    committedScheduleId: context.committedScheduleId || "",
    committedScheduleLabel: context.committedScheduleLabel || "",
    committedScheduleKey
  });
  const current = confirmed ? committedScheduleKey || scheduleKey : "";
  if (current || !confirmed) {
    operatorState.currentSchedule = current;
    operatorState.lastNormalSchedule = current;
  }
}

/** 選んでいたイベント・日程を空にします（ログインし直したとき・ログアウトのとき） */
export function resetPageContextSelection() {
  operatorSession.pageContext = {
    ...operatorSession.pageContext,
    ...emptyPageContext(),
    committedScheduleId: "",
    committedScheduleLabel: "",
    committedScheduleKey: "",
    selectionConfirmed: false
  };
  Object.assign(operatorState, {
    selectionConfirmed: false,
    activeEventId: "",
    activeScheduleId: "",
    activeEventName: "",
    activeScheduleLabel: "",
    currentSchedule: "",
    lastNormalSchedule: "",
    // 古い割り当てを出さない
    channelAssignment: null
  });
}

/**
 * events の画面で選んでいるもの（operatorContext）を、状態に入れます。
 * ログインの準備が済む前は入れない（済んだときに telop-session.js が、その時の選択を入れる）。
 * @param {Record<string, any>} context
 */
export function applyEventsContext(context = {}) {
  if (!operatorSession.isAuthorized) return;
  const read = (key) => ensureString(context[key]);
  const eventId = read("eventId");
  const scheduleId = read("scheduleId");
  const eventName = read("eventName");
  const scheduleLabel = read("scheduleLabel");
  const committedScheduleId = read("committedScheduleId");
  const committedScheduleLabel = read("committedScheduleLabel");
  const startAt = read("startAt");
  const endAt = read("endAt");
  const presenceEntryId = ensureString(context.presenceEntryId || context.entryId || context.sessionId);
  const scheduleKey = derivePresenceScheduleKey(eventId, { scheduleKey: read("scheduleKey"), scheduleId, scheduleLabel }, presenceEntryId);
  const committedKey = derivePresenceScheduleKey(
    eventId,
    { scheduleKey: read("committedScheduleKey"), scheduleId: committedScheduleId, scheduleLabel: committedScheduleLabel },
    presenceEntryId
  );
  const confirmed = context.selectionConfirmed === true;
  const pick = (value) => (confirmed ? value : "");
  operatorSession.pageContext = {
    ...operatorSession.pageContext,
    eventId: pick(eventId),
    scheduleId: pick(scheduleId),
    eventName: pick(eventName),
    scheduleLabel: pick(scheduleLabel),
    committedScheduleId: pick(committedScheduleId),
    committedScheduleLabel: pick(committedScheduleLabel),
    committedScheduleKey: pick(committedKey),
    startAt: pick(startAt),
    endAt: pick(endAt),
    scheduleKey: pick(scheduleKey),
    selectionConfirmed: confirmed
  };
  applyContextToState();

  // 文脈の日程を、日程の情報に足す（データベースにまだ無いときに使う）
  const contextSchedules = {};
  if (scheduleKey) {
    contextSchedules[scheduleKey] = { key: scheduleKey, eventId, scheduleId, eventName, label: scheduleLabel || scheduleId, startAt, endAt };
  }
  if (committedKey) {
    contextSchedules[committedKey] = {
      key: committedKey,
      eventId,
      scheduleId: committedScheduleId,
      eventName,
      label: committedScheduleLabel || committedScheduleId,
      startAt,
      endAt
    };
  }
  questionSources.contextSchedules = contextSchedules;
  telopControlsState.shown = true;
  updateScheduleContext({ force: true });
}

/** 通常質問の一覧に使う日程のキー（扱っている日程・確定した日程・前に見ていた日程の順） */
export function resolveNormalScheduleKey() {
  const context = operatorSession.pageContext || {};
  const candidates = [
    operatorState.currentSchedule,
    operatorState.committedScheduleKey,
    operatorState.lastNormalSchedule,
    context.selectionConfirmed ? context.scheduleKey : ""
  ];
  const found = candidates.map((value) => String(value || "").trim()).find(Boolean);
  return found || String(resolveCurrentScheduleKey(view()) || "").trim();
}

/**
 * 扱うイベント・日程を決め直し、状態・文脈・購読に入れます。決め方は src/lib/schedule-context.js の resolveScheduleContext。
 * @param {{ onlyIfChanged?: boolean, selectionConfirmed?: boolean }} [options]
 *   onlyIfChanged：文脈（pageContext）が変わらなければ、状態だけを合わせて終わる
 */
export function updateScheduleContext(options = {}) {
  const { onlyIfChanged = false, selectionConfirmed: selectionConfirmedOption } = options || {};
  const context = operatorSession.pageContext || {};
  const state = operatorState;
  const next = resolveScheduleContext({
    context,
    selectionConfirmedOption,
    currentSchedule: state.currentSchedule,
    activeEventId: state.activeEventId,
    getAssignment: () => state.channelAssignment || resolveDisplayAssignment(view()),
    resolveLabel: (key, fallbackLabel, fallbackScheduleId) => resolveScheduleLabel(view(), key, fallbackLabel, fallbackScheduleId),
    metadataMap: state.scheduleMetadata instanceof Map ? state.scheduleMetadata : null,
    eventsMap: state.eventsById instanceof Map ? state.eventsById : null
  });
  const { eventId, scheduleId, scheduleKey, scheduleLabel } = next;

  if (scheduleKey) {
    state.currentSchedule = scheduleKey;
    state.lastNormalSchedule = scheduleKey;
  } else if (!next.applySelection) {
    state.currentSchedule = "";
    state.lastNormalSchedule = "";
  }
  state.activeEventId = eventId;
  state.activeScheduleId = scheduleId;
  state.activeEventName = next.eventName;
  state.activeScheduleLabel = scheduleLabel;

  if (onlyIfChanged && typeof selectionConfirmedOption === "undefined" && !scheduleContextChanged(context, next)) return;

  operatorSession.pageContext = {
    ...context,
    eventId,
    scheduleId,
    eventName: next.eventName,
    scheduleLabel,
    startAt: next.startAt,
    endAt: next.endAt,
    scheduleKey: scheduleKey || "",
    selectionConfirmed: next.selectionConfirmed
  };
  state.selectionConfirmed = next.selectionConfirmed;

  followOperatorPresence();
  followActiveChannel();

  // 割り当てから決めたのでなければ、確定した日程にディスプレイを合わせる
  if (next.selectionConfirmed && eventId && scheduleId && !next.assignmentDerivedSelection) {
    autoLockDisplaySchedule(eventId, scheduleId, scheduleLabel);
  }
}

/**
 * 扱っているイベント・日程に合わせて、購読を付け替えます（同じなら何もしない）。
 * 質問・ディスプレイのセッション・表示の状態。表示の状態を付け替えたときは、在席と質問の状態も付け替え、自動の固定を確かめる。
 */
export function followActiveChannel() {
  followQuestionEvent();
  // イベントが無ければ、表示の状態の購読をやめる（followRenderChannel がやめる）
  if (!String(activeChannel.value.eventId || "").trim()) {
    followRenderChannel();
    return;
  }
  followDisplayEvent();
  if (!followRenderChannel()) return;
  followOperatorPresence();
  evaluateScheduleConflict();
  startQuestionStatusStream();
}

// --- 質問の種類・ジャンル -------------------------------------------------------------

function normalizeSubTab(value) {
  const candidate = String(value || "").trim();
  return SUB_TAB_OPTIONS.has(candidate) ? candidate : "all";
}

/** 前に開いていた質問の種類（すべて・通常・Pick Up） */
function loadPreferredSubTab() {
  try {
    return normalizeSubTab(localStorage.getItem(QUESTIONS_SUBTAB_KEY) || "");
  } catch {
    return "all";
  }
}

/** 文脈と購読を合わせ、一覧を読み直します */
function syncAfterFilterChange() {
  updateScheduleContext({ onlyIfChanged: true });
  followActiveChannel();
  refreshQuestionList();
}

/** 質問の種類を切り替えます（覚えておき、次に開いたときもそれにする） */
export function switchSubTab(tabName) {
  if (!tabName) return;
  const previous = operatorState.currentSubTab;
  if (tabName === previous) return;
  operatorState.currentSubTab = tabName;
  telopControlsState.subTab = tabName;
  if (previous === "normal" && tabName !== "normal") operatorState.lastNormalSchedule = operatorState.currentSchedule || "";
  operatorState.currentSchedule = tabName === "normal" ? operatorState.lastNormalSchedule || "" : "";
  syncAfterFilterChange();
  try {
    localStorage.setItem(QUESTIONS_SUBTAB_KEY, normalizeSubTab(tabName));
  } catch {
    // 覚えられなくても続ける
  }
}

/** ジャンルで絞り込みます（"all"・空は「すべて」） */
export function switchGenre(genreKey) {
  const trimmed = String(genreKey ?? "").trim();
  const nextGenre = !trimmed || trimmed.toLowerCase() === GENRE_ALL_VALUE ? "" : resolveGenreLabel(trimmed);
  if (nextGenre === (typeof operatorState.currentGenre === "string" ? operatorState.currentGenre : "")) return;
  operatorState.currentGenre = nextGenre;
  telopControlsState.genre = nextGenre;
  if (operatorState.currentSubTab === "normal" && operatorState.lastNormalSchedule) {
    operatorState.currentSchedule = operatorState.lastNormalSchedule;
  }
  syncAfterFilterChange();
}

/** 前に開いていた質問の種類にします（無ければ、文脈と購読を合わせるだけ） */
export function applyPreferredSubTab() {
  const preferred = loadPreferredSubTab();
  if (preferred && preferred !== operatorState.currentSubTab) switchSubTab(preferred);
  else syncAfterFilterChange();
}
