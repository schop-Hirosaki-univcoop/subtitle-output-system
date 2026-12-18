// main.js: ディスプレイ（display.html）の処理の入口です。
// 以前は display.html の中に直接書いていたものを、そのまま移しました（分割の途中。docs/local-emulator.md の確認環境で確かめる）。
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
  onSession: (session) => applyChannelFromSession(session),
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

// ★ 状態レポート（display → Firebase）
function reportRender(phase, info = {}) {
  return displaySession.report(phase, info);
}

const radioNameEl = document.getElementById('radio-name');
const questionEl = document.getElementById('question');
const genrePanelEl = document.getElementById('genre-panel');
const genreValueEl = document.getElementById('genre-label');
const telopCanvas = document.getElementById('telop-canvas');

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

const telopWrap = document.querySelector('#telop-canvas .telop-wrap');
const telopBox  = document.querySelector('#telop-canvas .telop-box');
const nameTagEl = document.getElementById('name-tag');

// 初期状態は非表示に（データ到着まで）
telopCanvas.classList.add('hidden');

// 表示/非表示の制御ヘルパ
// ★ レース対策トークン
let __updateToken = 0;
let __currentToken = 0;

function buildNowShowingPayload(source = {}) {
  // 完全正規化: uidのみ保存（name, question, genre, participantId, pickup, sideTelopLeft, sideTelopRightは削除）
  // sideTelopLeft/Rightはrender/events/{eventId}/{scheduleId}/sideTelopsから取得可能
  const payload = {};
  if (source?.uid) {
    payload.uid = String(source.uid).trim();
  }
  // 既存データとの互換性のため、uidがない場合は空文字を設定
  if (!payload.uid) {
    payload.uid = '';
  }
  return payload;
}

async function showTelop(next){
  const token = (++__updateToken || 1);
  __currentToken = token;
  const showingPayload = buildNowShowingPayload(next);
  reportRender('showing', { nowShowing: showingPayload });
  try{
    if (__currentToken !== token) return;
    await flipResize(next);
    if (__currentToken !== token) return;
    const visiblePayload = buildNowShowingPayload(next);
    await reportRender('visible', { nowShowing: visiblePayload });
  } catch(e){
    logDisplayLinkError('Failed to show telop', e);
    await reportRender('error', { error: String(e && e.message || e) });
    // ★ 自動復帰：5秒後に hidden へ
    setTimeout(async () => {
      if (__currentToken === token) {
        try { await reportRender('hidden'); } catch(_) {}
      }
    }, 5000);
    return;
  }
  // 念のため：テキストは必ず可視状態に戻し、高さロックも解除してから入場
  ensureTextVisible();
  telopWrap.style.transform = '';
  telopWrap.style.transition = '';
  telopCanvas.classList.remove('hidden','hide');
  void telopCanvas.offsetWidth;            // アニメ再起動
  telopCanvas.classList.add('show');
}
async function hideTelop(){
  const token = (++__updateToken || 1);
  __currentToken = token;
  reportRender('hiding');
  try{
    if (__currentToken !== token) return;
    await buildOut();
    if (__currentToken !== token) return;
    // ビルドアウト完了時：中身もクリアしたいので nowShowing を null に
    await reportRender('hidden', { nowShowing: null });
  } catch(e){
    logDisplayLinkError('Failed to hide telop', e);
    await reportRender('error', { error: String(e && e.message || e) });
    setTimeout(async () => {
      if (__currentToken === token) {
        try { await reportRender('hidden'); } catch(_) {}
      }
    }, 5000);
  }
}
// 入退場アニメ終了時の後始末
let pendingClear = false;
telopWrap?.addEventListener('animationend', (e)=>{
  if (e.animationName === 'telopIn'){
    // 入場アニメの transform をクリア（以降の FLIP と競合させない）
    telopCanvas.classList.remove('show');
  }
  if (e.animationName === 'telopOut'){
    telopCanvas.classList.add('hidden');
    telopCanvas.classList.remove('hide');
    if (pendingClear){
      radioNameEl.textContent = '';
      genreValueEl.textContent = '';
      genrePanelEl.classList.add('is-empty');
      questionEl.innerHTML = '';
      radioNameEl.classList.remove('no-label');
      prevName = ''; prevQuestion = ''; prevGenre = '';
      pendingClear = false;
    }
  }
});

// アニメの取りこぼし防止（animationend が飛ばなくても確実に進む）
function fadeOut(el){
  el.classList.remove('text-swap-in','text-swap-out');
  void el.offsetWidth; el.classList.add('text-swap-out');
  return new Promise((resolve)=>{
    const done = ()=> resolve();
    el.addEventListener('animationend', done, { once:true });
    setTimeout(done, 280); // フォールバック
  });
}
function fadeIn(el){
  el.classList.remove('text-swap-out');
  void el.offsetWidth; el.classList.add('text-swap-in');
  const cleanup = ()=> el.classList.remove('text-swap-in');
  el.addEventListener('animationend', cleanup, { once:true });
  setTimeout(cleanup, 320); // フォールバック
}

// 念のため：強制的に可視へ戻すユーティリティ
function ensureTextVisible(){
  [radioNameEl, genrePanelEl, questionEl].forEach(el=>{
    el.classList.remove('text-swap-out','text-swap-in');
    el.style.opacity = ''; // カスタムで触っていればリセット
  });
}

// ★ 退場アニメ（.hide を付けて telopOut の終了を待つ）
function buildOut(){
  return new Promise((resolve)=>{
    // すでに hidden なら何もしない
    if (telopCanvas.classList.contains('hidden')) { resolve(); return; }
    // 入場状態を外し、退場を開始
    telopCanvas.classList.remove('show');
    void telopCanvas.offsetWidth; // reflow でアニメ再始動を安定化
    telopCanvas.classList.add('hide');

    let settled = false;
    const onEnd = (e)=>{
      if (e.animationName !== 'telopOut') return;
      telopWrap.removeEventListener('animationend', onEnd);
      settled = true;
      resolve();
    };
    telopWrap.addEventListener('animationend', onEnd);
    // フォールバック（アニメイベント取りこぼし対策）
    setTimeout(()=>{
      if (!settled){
        telopWrap.removeEventListener('animationend', onEnd);
        resolve();
      }
    }, 450);
  });
}

/* ===== FLIP（scaleY）で“現在→目標”にだけ補間：超なめらか ===== */
function applyTexts(next){
  // ラベル制御 → テキストの順で（疑似要素の有無が高さに効くため）
  radioNameEl.classList.toggle('no-label', next.noLabel);
  radioNameEl.textContent = next.name || '';
  const genreText = (next.genre || '').trim();
  genreValueEl.textContent = genreText;
  genrePanelEl.classList.toggle('is-empty', !genreText);
  questionEl.innerHTML    = applyRuby(next.question || '');
}
async function fontsReady(){
  if (!document.fonts) return;
  if (document.fonts.status === 'loaded') return;
  await Promise.race([
    document.fonts.ready.catch(()=>{}),
    new Promise(res=>setTimeout(res,1500))
  ]);
}
// FLIP：ラッパ（タブ＋本文）を scaleY、タブを scaleX で滑らかに補間
function flipResize(next){
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const firstH = telopWrap.offsetHeight | 0;   // いまの見た目高さ（タブ含む）
  const firstW = nameTagEl.offsetWidth | 0;    // いまのタブ幅
  applyTexts(next);                             // ← 先に最終内容へ（レイアウト確定）
  void telopWrap.offsetHeight;                 // reflow
  const lastH  = telopWrap.offsetHeight | 0;   // 最終高さ
  const lastW  = nameTagEl.offsetWidth | 0;    // 最終タブ幅

  const doH = (!!firstH && !!lastH && Math.abs(lastH - firstH) >= 2);
  const doW = (!!firstW && !!lastW && Math.abs(lastW - firstW) >= 2);
  if (reduce || (!doH && !doW)) return Promise.resolve();

  if (doH){
    telopWrap.style.transition = 'none';
    telopWrap.style.transform  = `scaleY(${firstH / lastH})`;
  }
  if (doW){
    nameTagEl.style.transition = 'none';
    nameTagEl.style.transform  = `scaleX(${firstW / lastW})`;
  }
  // transform を同フレーム適用（チラつき防止）
  void getComputedStyle(telopWrap).transform;
  void getComputedStyle(nameTagEl).transform;

  return new Promise(resolve=>{
    requestAnimationFrame(()=>{
      requestAnimationFrame(()=>{
        const tr = `transform var(--dur-flip) var(--ease-flip)`;
        let pending = 0;
        const cleanup = ()=>{
          if (doH){ telopWrap.style.transition=''; telopWrap.style.transform=''; }
          if (doW){ nameTagEl.style.transition=''; nameTagEl.style.transform=''; }
          resolve();
        };
        const done = ()=>{ if(--pending<=0) cleanup(); };
        if (doH){
          pending++;
          telopWrap.style.transition = tr;
          telopWrap.style.transform  = 'scaleY(1)';
          telopWrap.addEventListener('transitionend', done, {once:true});
        }
        if (doW){
          pending++;
          nameTagEl.style.transition = tr;
          nameTagEl.style.transform  = 'scaleX(1)';
          nameTagEl.addEventListener('transitionend', done, {once:true});
        }
        setTimeout(cleanup, 450); // フォールバック
      });
    });
  });
}

let prevName = '', prevQuestion = '', prevGenre = '';
// 連続更新の競合防止用トークン
let updateToken = 0;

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

async function handleNowShowingSnapshot(snapshot) {
  const telopData  = snapshot.val() || null;
  // 完全正規化: uidから情報を取得（既存データとの互換性のため、telopDataから直接取得をフォールバックとして使用）
  let name = telopData?.name ?? '';
  let question = telopData?.question ?? '';
  let genre = telopData?.genre != null ? String(telopData.genre) : '';
  const uid = telopData?.uid ? String(telopData.uid).trim() : '';
  let participantId = telopData?.participantId ? String(telopData.participantId) : '';
  let pickup = telopData?.pickup === true;

  // uidがある場合は参照先から取得
  if (uid) {
    try {
      // questions/normal/{uid}から取得
      const questionRef = ref(database, normalQuestionPath(uid));
      const questionSnap = await get(questionRef);
      if (questionSnap?.exists()) {
        const questionData = questionSnap.val() || {};
        if (!name && questionData.name) {
          name = String(questionData.name || '').trim();
        }
        if (!question && questionData.question) {
          question = String(questionData.question || '').trim();
        }
        if (!genre && questionData.genre) {
          genre = String(questionData.genre || '').trim();
        }
        // pickupはquestions/normalには存在しないため、questions/pickupの存在確認が必要
        // ただし、通常はquestions/normalに存在しない場合はpickupと判断
        if (questionData.type === 'pickup') {
          pickup = true;
        }
        // participantIdはtokenから取得する必要があるが、display.htmlでは不要な可能性が高い
        // 既存データとの互換性のため、telopDataから取得した値を保持
      } else {
        // questions/pickup/{uid}を確認
        const pickupRef = ref(database, pickupQuestionPath(uid));
        const pickupSnap = await get(pickupRef);
        if (pickupSnap?.exists()) {
          const pickupData = pickupSnap.val() || {};
          if (!name && pickupData.name) {
            name = String(pickupData.name || '').trim();
          }
          if (!question && pickupData.question) {
            question = String(pickupData.question || '').trim();
          }
          if (!genre && pickupData.genre) {
            genre = String(pickupData.genre || '').trim();
          }
          pickup = true;
        }
      }
    } catch (error) {
      logDisplayLinkWarn('Failed to fetch question data from uid', { uid, error });
      // エラー時は既存データをフォールバックとして使用
    }
  }

  const hasQuestion = !!(question && question.trim().length);

  // 完全正規化: sideTelopRightはnowShowingから削除（sideTelops/rightから取得可能）
  // applySideTelopsは既にsideTelops/rightを監視しているため、nowShowingから取得する必要はない

  if (!hasQuestion){
    logDisplayLinkInfo('Received nowShowing clear request', {
      eventId: channelEventId || null,
      scheduleId: channelScheduleId || null,
      previousName: prevName || null
    });
  } else {
    logDisplayLinkInfo('Received nowShowing payload', {
      eventId: channelEventId || null,
      scheduleId: channelScheduleId || null,
      uid: uid || null,
      participantId: participantId || null,
      pickup,
      name,
      hasGenre: !!genre
    });
  }

  if (!hasQuestion){
    // 非表示へ（座布団ごと退場）…中身は退場完了後に消す
    pendingClear = true;
    hideTelop();
    return;
  }

  // ラベル制御（Pick Up Question はラベル非表示）※ ここでは切り替え“しない”
  const isPickup = (n, flag) => flag === true || String(n).trim().toLowerCase().replace(/\s+/g,'') === 'pickupquestion';
  const willNoLabel = isPickup(name, pickup);
  // ★ nowShowing 更新時に前回値との差分を把握して、必要なDOMだけを入れ替える
  const nameChanged  = name.trim() !== prevName.trim();
  const qChanged     = question.trim() !== prevQuestion.trim();
  const prevGenreTrim = prevGenre.trim();
  const genreTrim   = genre.trim();
  const genreChanged = genreTrim !== prevGenreTrim;
  const labelChanged = (radioNameEl.classList.contains('no-label') !== willNoLabel);
  const nameOrLabelChanged = nameChanged || labelChanged;
  const hadGenre = prevGenreTrim.length > 0;
  const hasGenre = genreTrim.length > 0;
  const myToken     = ++updateToken;  // 後着優先

  // 座布団自体は出す（入場アニメは showTelop が担当）
  if (telopCanvas.classList.contains('hidden')) {
    // 初回は next を渡して入場（座布団サイズは telopIn アニメで表示）
    const next = { name, question, genre, noLabel: willNoLabel, uid, participantId, pickup };
    // 初回でも本文は先に適用してOK（入場はクラスで実施）
    radioNameEl.textContent = name;
    const genreText = genre.trim();
    genreValueEl.textContent = genreText;
    genrePanelEl.classList.toggle('is-empty', !genreText);
    questionEl.innerHTML    = applyRuby(question);
    radioNameEl.classList.toggle('no-label', willNoLabel);
    showTelop(next);
  } else {
    // 表示中：変化した要素を同時にフェードアウト
    const outs = [];
    if (nameOrLabelChanged) outs.push(fadeOut(radioNameEl));
    if (genreChanged && hadGenre) outs.push(fadeOut(genrePanelEl));
    if (qChanged)           outs.push(fadeOut(questionEl));
    if (outs.length){
      Promise.all(outs).then(async ()=>{
        if (myToken !== updateToken) return; // レース対策
        const next = { name, question, genre, noLabel: willNoLabel, uid, participantId, pickup };

        // ★ 変更開始＝showing（phase と updatedAt を更新）
        // 完全正規化: uidのみ保存
        const showingPayload = buildNowShowingPayload({ uid });
        reportRender('showing', { nowShowing: showingPayload });

        await fontsReady();
        await flipResize(next);              // サイズ補間（座布団も滑らか）
        if (myToken !== updateToken) return; // レース対策

        // テキストはクロスフェードで復帰
        if (nameOrLabelChanged) fadeIn(radioNameEl);
        if (genreChanged && hasGenre) fadeIn(genrePanelEl);
        if (qChanged)           fadeIn(questionEl);
        ensureTextVisible();

        // ★ 反映完了＝visible（nowShowing と updatedAt を確定）
        // 完全正規化: uidのみ保存
        const visiblePayload = buildNowShowingPayload({ uid });
        reportRender('visible', { nowShowing: visiblePayload });
      });
    } else {
      // 変更なしでも不可視が残っていたら強制復帰
      ensureTextVisible();
      // // 同一内容の再通知でも更新時刻を刻みたいなら↓を有効化
      // reportRender('visible', { nowShowing: { name, question } });
    }
  }
  prevName = name; prevQuestion = question; prevGenre = genre;
}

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
    handleNowShowingSnapshot(snapshot).catch((error) => {
      logDisplayLinkError('Failed to handle nowShowing snapshot', error);
    });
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
