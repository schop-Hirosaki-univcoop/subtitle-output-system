// operator-state.js: テロップ操作の状態です（Vue の shallowReactive。中の Map・配列は見張らないので、書き換えるときはいつも入れ替える）。
// ログアウトしたら resetOperatorState で初めに戻す。読み書きは、まだ scripts/operator が行う（移し終えたら、領域ごとの状態に分ける）。
import { shallowReactive } from "vue";
import { DISPLAY_ASSET } from "../../scripts/operator/display-status.js";

/** 初めの状態 */
export function createInitialState() {
  return {
    questionsByUid: new Map(),
    // 購読している質問の状態（questionStatus/{eventId}）。読み方は question-list-model.js の selectQuestionStatus
    questionStatusEvent: null,
    allQuestions: [],
    currentSubTab: "all",
    currentGenre: "",
    currentSchedule: "",
    lastNormalSchedule: "",
    availableSchedules: [],
    scheduleDetails: new Map(),
    scheduleMetadata: new Map(),
    activeEventId: "",
    activeScheduleId: "",
    activeEventName: "",
    activeScheduleLabel: "",
    committedScheduleId: "",
    committedScheduleLabel: "",
    committedScheduleKey: "",
    selectionConfirmed: false,
    eventsById: new Map(),
    tokensByToken: new Map(),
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

export const operatorState = shallowReactive(createInitialState());

/** 初めの状態に戻す（ログアウトしたとき） */
export function resetOperatorState() {
  Object.assign(operatorState, createInitialState());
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
