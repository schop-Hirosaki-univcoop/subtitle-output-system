// operator-state.js: テロップ操作の状態です（Vue の shallowReactive。中の Map・配列は見張らないので、書き換えるときはいつも入れ替える）。
// 質問・イベント・日程のデータは questionSources に置き、一覧に使う形（scheduleMetadata など）は computed で求める。
// ログアウトしたら resetOperatorState で初めに戻す。読み書きは、まだ scripts/operator が行う（移し終えたら、領域ごとの状態に分ける）。
import { shallowReactive, computed } from "vue";
import {
  buildEventsById,
  buildScheduleMetadata,
  buildTokensMap,
  buildQuestionsByUid,
  buildQuestionList
} from "../lib/operator-questions.js";
import { resolveActiveChannel } from "../lib/operator-channel.js";
import { DISPLAY_ASSET } from "../../scripts/operator/display-status.js";

/** 初めの状態 */
export function createInitialState() {
  return {
    currentSubTab: "all",
    currentGenre: "",
    currentSchedule: "",
    lastNormalSchedule: "",
    availableSchedules: [],
    scheduleDetails: new Map(),
    activeEventId: "",
    activeScheduleId: "",
    activeEventName: "",
    activeScheduleLabel: "",
    committedScheduleId: "",
    committedScheduleLabel: "",
    committedScheduleKey: "",
    selectionConfirmed: false,
    selectedRowData: null,
    lastDisplayedUid: null,
    renderState: null,
    displaySession: null,
    displaySessions: [], // 複数display.htmlの同時表示に対応
    isDisplaySessionActive: false,
    displaySessionLastActive: null,
    renderChannelOnline: null,
    /** display.html があるか（display-status.js の DISPLAY_ASSET） */
    displayAsset: DISPLAY_ASSET.UNCHECKED,
    autoLockAttemptKey: "",
    autoLockAttemptAt: 0,
    operatorPresenceEventId: "",
    operatorPresenceByUser: new Map(),
    channelAssignment: null,
    isChannelLocking: false,
    sideTelopChannelKey: "",
    sideTelopLastPushedText: "",
    sideTelopEntries: [],
    sideTelopActiveIndex: 0,
    sideTelopEditingIndex: null,
    sideTelopSelectedIndex: null
  };
}

/**
 * 購読で届いたデータ（そのまま）。質問の一覧に使う形は、下の computed で求める。
 * 書くのは、購読の結果を受け取る所だけ（scripts/operator/app.js・auth-manager.js・context-manager.js）
 */
export const questionSources = shallowReactive({
  /** 選んでいるイベントの質問（通常）と Pick Up（src/services/event-question-source.js） */
  questions: { normal: {}, pickup: {} },
  /** 選んでいるイベントの質問フォームのリンク（token → eventId・scheduleId） */
  tokens: new Map(),
  /** 質問の状態（questionStatus/{eventId}）。読み方は question-list-model.js の selectQuestionStatus */
  statusEvent: null,
  /** イベントと日程（questionIntake/events・questionIntake/schedules） */
  eventsBranch: {},
  schedulesBranch: {},
  /** events の画面から受け取った文脈の日程（データベースに無いときだけ使う） */
  contextSchedules: {}
});

export function resetQuestionSources() {
  Object.assign(questionSources, {
    questions: { normal: {}, pickup: {} },
    tokens: new Map(),
    statusEvent: null,
    eventsBranch: {},
    schedulesBranch: {},
    contextSchedules: {}
  });
}

const eventsById = computed(() => buildEventsById(questionSources.eventsBranch));
const scheduleMetadata = computed(() => {
  const map = buildScheduleMetadata(questionSources.schedulesBranch, eventsById.value);
  Object.entries(questionSources.contextSchedules).forEach(([key, entry]) => {
    if (!map.has(key)) map.set(key, entry);
  });
  return map;
});
const tokensByToken = computed(() => buildTokensMap(questionSources.tokens));
const questionsByUid = computed(() => buildQuestionsByUid(questionSources.questions));
/** 質問の一覧。回答済・選択中は、扱っている日程（Pick Up の状態を置く場所）から読む */
const allQuestions = computed(() =>
  buildQuestionList(
    questionsByUid.value,
    questionSources.statusEvent,
    resolveActiveChannel({ state: operatorState, pageContext: operatorSession.pageContext }),
    { scheduleMetadata: scheduleMetadata.value, eventsById: eventsById.value, tokensByToken: tokensByToken.value }
  )
);

// 求めた値は、今までと同じく operatorState から読めるようにする（書き換えない）
const raw = createInitialState();
Object.defineProperties(raw, {
  eventsById: { get: () => eventsById.value, enumerable: true },
  scheduleMetadata: { get: () => scheduleMetadata.value, enumerable: true },
  tokensByToken: { get: () => tokensByToken.value, enumerable: true },
  questionsByUid: { get: () => questionsByUid.value, enumerable: true },
  allQuestions: { get: () => allQuestions.value, enumerable: true },
  questionStatusEvent: { get: () => questionSources.statusEvent, enumerable: true }
});

export const operatorState = shallowReactive(raw);

/** 初めの状態に戻す（ログアウトしたとき） */
export function resetOperatorState() {
  Object.assign(operatorState, createInitialState());
  resetQuestionSources();
}

/** テロップ操作の画面の、ログインと文脈の状態（バナーと操作のバーが読む） */
export const operatorSession = shallowReactive({
  /** ログインの準備（ensureAdmin・購読）が済んだか */
  isAuthorized: false,
  /** events の画面から受け取った文脈を、テロップ操作が決め直したもの（questions.js の updateScheduleContext） */
  pageContext: {},
  /** ログインしている人 */
  operatorIdentity: { uid: "", email: "", displayName: "" }
});
