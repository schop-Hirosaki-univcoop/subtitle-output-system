// main.js: ディスプレイ（display.html）の処理の入口です。チャンネル（表示するイベントと日程）を決め、各部品をつなぎます。
// - セッション・在席・表示状態の報告: display-session.js
// - 質問のテロップ: 何を出すか now-showing.js、どう出すか telop-view.js
// - 左右のテロップの文字: side-telop.js、ルビ: ../shared/ruby-dictionary.js
// 画面での確認は、ローカルの確認環境（npm run dev:local。docs/local-emulator.md）で行えます。
import { ref, onValue, update, serverTimestamp, get, set, remove, onDisconnect } from "../shared/firebase/sdk-database.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signOut } from "../shared/firebase/sdk-auth.js";
import { getFirebaseApp, getFirebaseDatabase, prepareAuth } from "../shared/firebase/app.js";
import { getRenderStatePath, getNowShowingPath, getSideTelopPath, parseChannelParams } from "../shared/channel-paths.js";
import { selectRubyEntries, renderRubyHtml } from "../shared/ruby-dictionary.js";
import {
  formatScheduleText,
  splitSideTelopLines,
  resolveActiveRightPreset,
  resolveSideTelops,
  updateSideTelopFallback as computeSideTelopFallback
} from "./side-telop.js";
import { createDisplaySessionController, resolveChannelFromSession } from "./display-session.js";
import { createNowShowingWatcher } from "./now-showing.js";
import { createTelopView } from "./telop-view.js";
import {
  DICTIONARY_PATH,
  isUsableKey,
  questionIntakeEventPath,
  questionIntakeSchedulePath,
  normalQuestionPath,
  pickupQuestionPath
} from "../shared/rtdb-paths.js";
import { info as logDisplayLinkInfo, warn as logDisplayLinkWarn, error as logDisplayLinkError } from "../shared/display-link-logger.js";

const app = getFirebaseApp();
const urlSearchParams = new URL(location.href).searchParams;
// 低負荷モード (?lowgpu=1) を有効化
if (urlSearchParams.get('lowgpu') === '1') {
  document.body.classList.add('low-gpu');
}
const database = getFirebaseDatabase();
const auth = prepareAuth(getAuth(app));

const initialChannel = parseChannelParams(urlSearchParams);
const initialEventId = typeof initialChannel.eventId === 'string' ? initialChannel.eventId.trim() : '';
const initialScheduleId = typeof initialChannel.scheduleId === 'string' ? initialChannel.scheduleId.trim() : '';
const queryEventPinned = initialEventId.length > 0;
const querySchedulePinned = queryEventPinned && initialScheduleId.length > 0;
let channelEventId = queryEventPinned ? initialEventId : '';
let channelScheduleId = querySchedulePinned ? initialScheduleId : '';
// eventIdが必須のため、初期化時は空の参照を設定（setChannelで正しいパスに更新される）
let renderRef = null;
let nowShowingRef = null;
let sideTelopRef = null;
if (channelEventId) {
  try {
    renderRef = ref(database, getRenderStatePath(channelEventId, channelScheduleId));
    nowShowingRef = ref(database, getNowShowingPath(channelEventId, channelScheduleId));
    sideTelopRef = ref(database, getSideTelopPath(channelEventId, channelScheduleId));
  } catch (error) {
    logDisplayLinkError('Failed to initialize render refs', error);
  }
}
let nowShowingUnsubscribe = null;
let sideTelopUnsubscribe = null;
let scheduleMetadataUnsubscribe = null;

// セッション・在席・表示状態の報告（scripts/display/display-session.js）
const displaySession = createDisplaySessionController({
  database,
  auth,
  ops: { ref, get, set, update, remove, onValue, onDisconnect, serverTimestamp },
  getChannel: () => ({ eventId: channelEventId, scheduleId: channelScheduleId }),
  getRenderRef: () => renderRef,
  onSession: (session) => {
    applyChannelFromSession(session);
    // 承認されたら（GAS がセッションに割り当てを書いたら）、承認前に読めなかった質問を読み直す（B19）
    if (session?.assignment) {
      nowShowingWatcher.retryFailed();
    }
  },
  logger: { info: logDisplayLinkInfo, warn: logDisplayLinkWarn, error: logDisplayLinkError }
});

logDisplayLinkInfo('Display initialized', {
  eventId: channelEventId || null,
  scheduleId: channelScheduleId || null,
  queryEventPinned,
  querySchedulePinned
});

refreshSideTelopFallbackFromMeta(channelEventId, channelScheduleId).catch(() => {});

function setChannel(eventId, scheduleId) {
  const normalizedEvent = typeof eventId === 'string' ? eventId.trim() : '';
  const normalizedSchedule = typeof scheduleId === 'string' ? scheduleId.trim() : '';
  if (normalizedEvent === channelEventId && normalizedSchedule === channelScheduleId) {
    return;
  }
  channelEventId = normalizedEvent;
  channelScheduleId = normalizedSchedule;
  logDisplayLinkInfo('Display channel updated', {
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  // eventIdとscheduleIdが必須のため、どちらかが空の場合はエラーを投げる
  if (!channelEventId) {
    logDisplayLinkError('Display channel update failed: eventId is required');
    return;
  }
  // データベースのキーに使えない文字（. # $ [ ] /）を含む ID では、別の場所を読み書きしてしまうため表示しない
  if (!isUsableKey(channelEventId) || (channelScheduleId && !isUsableKey(channelScheduleId))) {
    logDisplayLinkError('Display channel update failed: invalid eventId or scheduleId');
    return;
  }
  renderRef = ref(database, getRenderStatePath(channelEventId, channelScheduleId));
  nowShowingRef = ref(database, getNowShowingPath(channelEventId, channelScheduleId));
  sideTelopRef = ref(database, getSideTelopPath(channelEventId, channelScheduleId));
  // セッションは uid ごと（同じイベントを複数のディスプレイで表示できるように）。チャンネルが変わったら購読し直す
  displaySession.subscribe();
  subscribeNowShowing();
  subscribeSideTelops();
  subscribeScheduleMetadata();
  displaySession.syncPresence('channel-change').catch(() => {});
  refreshSideTelopFallbackFromMeta(channelEventId, channelScheduleId).catch(() => {});
}

function applyChannelFromSession(session) {
  const next = resolveChannelFromSession(session, {
    eventPinned: queryEventPinned,
    schedulePinned: querySchedulePinned,
    eventId: channelEventId,
    scheduleId: channelScheduleId
  });
  logDisplayLinkInfo('Evaluating display assignment', {
    sessionEvent: session?.eventId || null,
    sessionSchedule: session?.scheduleId || null,
    assignmentEvent: session?.assignment?.eventId || null,
    assignmentSchedule: session?.assignment?.scheduleId || null,
    queryEventPinned,
    querySchedulePinned,
    nextChannel: next
  });
  if (next) {
    setChannel(next.eventId, next.scheduleId);
  }
}


// ★ 状態レポート（display → Firebase）
function reportRender(phase, info = {}) {
  return displaySession.report(phase, info);
}

const sideTelopLeftEl = document.getElementById('side-telop-left');
const sideTelopRightEl = document.getElementById('side-telop-right');
const sideTelopLeftBodyEl = sideTelopLeftEl?.querySelector('.side-telop__body');
const sideTelopRightBodyEl = sideTelopRightEl?.querySelector('.side-telop__body');

const urlSideLeft = (urlSearchParams.get('sideLeft') ?? urlSearchParams.get('sideL') ?? '').trim();
const urlSideRight = (urlSearchParams.get('sideRight') ?? urlSearchParams.get('sideR') ?? '').trim();
const defaultEventName = (urlSearchParams.get('eventName') ?? urlSearchParams.get('eventLabel') ?? '').trim();
const defaultScheduleLabel = (urlSearchParams.get('scheduleLabel') ?? '').trim();
const defaultScheduleDate = (urlSearchParams.get('scheduleDate') ?? urlSearchParams.get('date') ?? '').trim();
const defaultScheduleTime = (urlSearchParams.get('scheduleTime') ?? urlSearchParams.get('time') ?? '').trim();
const defaultScheduleText = defaultScheduleLabel
  || [defaultScheduleDate, defaultScheduleTime].filter(Boolean).join(' ');
const inferredSideLeft = [defaultEventName, defaultScheduleText]
  .filter(Boolean)
  .join('\n');

const sideTelopDefaults = {
  left: urlSideLeft || inferredSideLeft,
  right: urlSideRight || 'まずは自己紹介です…'
};
const sideTelopState = {
  fallback: sideTelopDefaults,
  active: { ...sideTelopDefaults }
};
let sideTelopMetaToken = 0;

function ensureString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// ルビの付け方はオペレーター画面のプレビューと同じ（scripts/shared/ruby-dictionary.js）
let dictionary = [];
onValue(ref(database, DICTIONARY_PATH), snap => { dictionary = selectRubyEntries(snap.val()); });

function applyRuby(text) {
  return renderRubyHtml(text, dictionary);
}

function setSideTelop(el, bodyEl, text){
  const { primary, secondary } = splitSideTelopLines(text);
  const primaryEl = bodyEl?.querySelector('.side-telop__line--primary');
  const secondaryEl = bodyEl?.querySelector('.side-telop__line--secondary');
  if (primaryEl) primaryEl.textContent = primary;
  if (secondaryEl) secondaryEl.textContent = secondary;
  if (el) el.classList.toggle('is-empty', !(primary || secondary));
}

function updateSideTelopFallback(next = {}) {
  const { fallback, payload } = computeSideTelopFallback(sideTelopState, next);
  sideTelopState.fallback = fallback;
  if (Object.keys(payload).length > 0) {
    applySideTelops(payload);
  }
}

function applySideTelops(payload = {}) {
  const next = resolveSideTelops(payload, sideTelopState.fallback);
  sideTelopState.active = next;
  setSideTelop(sideTelopLeftEl, sideTelopLeftBodyEl, next.left);
  setSideTelop(sideTelopRightEl, sideTelopRightBodyEl, next.right);
}

function handleSideTelopPresetSnapshot(snapshot) {
  const presets = typeof snapshot?.val === 'function' ? snapshot.val() : null;
  updateSideTelopFallback({ right: resolveActiveRightPreset(presets, sideTelopDefaults.right) });
}

async function refreshSideTelopFallbackFromMeta(eventId, scheduleId) {
  const normalizedEvent = ensureString(eventId);
  if (!normalizedEvent) {
    return;
  }
  const token = ++sideTelopMetaToken;
  try {
    const [eventSnap, scheduleSnap] = await Promise.all([
      get(ref(database, questionIntakeEventPath(normalizedEvent))),
      scheduleId ? get(ref(database, questionIntakeSchedulePath(normalizedEvent, scheduleId))) : Promise.resolve(null)
    ]);
    if (token !== sideTelopMetaToken) return;
    if (!eventSnap?.exists()) return;
    const eventData = eventSnap.val() || {};
    const eventName = ensureString(eventData.name);
    const schedule = scheduleSnap && typeof scheduleSnap.val === 'function' && scheduleSnap.exists()
      ? scheduleSnap.val() || {}
      : {};
    const scheduleText = formatScheduleText(schedule);
    const nextLeft = eventName && scheduleText ? `${eventName}\n${scheduleText}` : '';
    updateSideTelopFallback({ left: urlSideLeft || nextLeft });
  } catch (err) {
    logDisplayLinkWarn('Failed to fetch event metadata for side telops', err);
  }
}

applySideTelops();

// 質問のテロップ：何を出すか（now-showing.js）と、どう出すか（telop-view.js）
const telopView = createTelopView({
  document,
  applyRuby,
  reportRender,
  logger: { info: logDisplayLinkInfo, error: logDisplayLinkError }
});
const nowShowingWatcher = createNowShowingWatcher({
  database,
  ops: { ref, onValue },
  paths: { normal: normalQuestionPath, pickup: pickupQuestionPath },
  onContent: (content) => telopView.render(content),
  logger: { warn: logDisplayLinkWarn }
});

function subscribeNowShowing() {
  if (typeof nowShowingUnsubscribe === 'function') {
    nowShowingUnsubscribe();
  }
  if (!channelEventId || !nowShowingRef) {
    return;
  }
  const path = getNowShowingPath(channelEventId, channelScheduleId);
  logDisplayLinkInfo('Subscribing nowShowing stream', {
    path,
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  nowShowingUnsubscribe = onValue(nowShowingRef, (snapshot) => {
    nowShowingWatcher.setNowShowing(snapshot.val());
  });
}

function subscribeSideTelops() {
  if (typeof sideTelopUnsubscribe === 'function') {
    sideTelopUnsubscribe();
  }
  if (!channelEventId || !sideTelopRef) {
    return;
  }
  const path = getSideTelopPath(channelEventId, channelScheduleId);
  logDisplayLinkInfo('Subscribing sideTelop stream', {
    path,
    eventId: channelEventId || null,
    scheduleId: channelScheduleId || null
  });
  sideTelopUnsubscribe = onValue(sideTelopRef, handleSideTelopPresetSnapshot, (error) => {
    logDisplayLinkWarn('Failed to subscribe sideTelop stream', error);
  });
}

function subscribeScheduleMetadata() {
  if (typeof scheduleMetadataUnsubscribe === 'function') {
    scheduleMetadataUnsubscribe();
  }
  const normalizedEvent = ensureString(channelEventId);
  const normalizedSchedule = ensureString(channelScheduleId);
  if (!normalizedEvent || !normalizedSchedule) {
    scheduleMetadataUnsubscribe = null;
    return;
  }
  const scheduleRef = ref(database, questionIntakeSchedulePath(normalizedEvent, normalizedSchedule));
  const eventRef = ref(database, questionIntakeEventPath(normalizedEvent));
  logDisplayLinkInfo('Subscribing schedule metadata stream', {
    eventId: normalizedEvent,
    scheduleId: normalizedSchedule
  });

  let eventUnsubscribe = null;
  let scheduleUnsubscribe = null;

  const updateFromMetadata = () => {
    refreshSideTelopFallbackFromMeta(normalizedEvent, normalizedSchedule).catch((err) => {
      logDisplayLinkWarn('Failed to refresh side telop from metadata', err);
    });
  };

  eventUnsubscribe = onValue(eventRef, () => {
    updateFromMetadata();
  }, (error) => {
    logDisplayLinkWarn('Failed to subscribe event metadata stream', error);
  });

  scheduleUnsubscribe = onValue(scheduleRef, () => {
    updateFromMetadata();
  }, (error) => {
    logDisplayLinkWarn('Failed to subscribe schedule metadata stream', error);
  });

  scheduleMetadataUnsubscribe = () => {
    if (typeof eventUnsubscribe === 'function') {
      eventUnsubscribe();
    }
    if (typeof scheduleUnsubscribe === 'function') {
      scheduleUnsubscribe();
    }
  };
}

// --- 起動（ここまでで、すべての処理と状態の準備が済んでいる） ---

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    displaySession.reset();
    signInAnonymously(auth).catch(err => {
      logDisplayLinkError('Anonymous sign-in failed', err);
    });
    return;
  }

  if (!user.isAnonymous) {
    logDisplayLinkWarn('Non-anonymous user detected on display; re-authenticating anonymously.');
    displaySession.reset();
    try {
      await signOut(auth);
    } catch (err) {
      logDisplayLinkError('Failed to sign out non-anonymous user', err);
    }
    return;
  }

  displaySession.begin().catch(err => {
    logDisplayLinkError('Failed to establish display session', err);
  });
});

// ページを閉じるときは在席を消す（セッションは期限切れで無効になる）
window.addEventListener('pagehide', () => {
  displaySession.stopHeartbeat();
  displaySession.releasePresence();
});

window.addEventListener('beforeunload', () => {
  displaySession.stopHeartbeat();
  displaySession.releasePresence();
});

subscribeNowShowing();
subscribeSideTelops();
subscribeScheduleMetadata();
// セッションの購読は、セッションを作ったあと（uid が決まってから）に始まる
