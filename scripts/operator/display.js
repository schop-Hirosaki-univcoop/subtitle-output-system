// display.js: テロップ表示画面への状態配信やレンダリング制御を担います。
import { escapeHtml, formatOperatorName, formatRelative, normalizeUpdatedAt, renderRubyHtml } from "./utils.js";
import { isPickUpQuestion } from "./question-list-model.js";
import { telopControlsState } from "../../src/operator/telop-controls-state.js";

export function handleRenderUpdate(app, snapshot) {
  const rawSnapshotData = typeof snapshot?.val === "function" ? snapshot.val() : null;
  const exists = typeof snapshot?.exists === "function" ? snapshot.exists() : rawSnapshotData != null;
  const hadState = app?.state?.renderState != null;
  const sessionActive = app?.state?.isDisplaySessionActive === true;
  const snapshotActive = typeof app?.hasActiveDisplaySession === "function" && app.hasActiveDisplaySession();
  if (typeof app.updateRenderAvailability === "function") {
    const status = exists ? true : hadState && !(sessionActive || snapshotActive) ? false : null;
    app.updateRenderAvailability(status);
  }
  const snapshotData = rawSnapshotData || {};
  setLamp(app, snapshotData.phase);
  const phase = snapshotData.phase || "";
  // phase が hidden でも nowShowing 自体は最新値を参照し、送出クリア（nowShowing: null）を
  // 受け取ったタイミングだけでカード強調やステータスをリセットする。
  const now = snapshotData.nowShowing || null;
  
  const updatedAt = normalizeUpdatedAt(snapshotData.updatedAt) || 0;
  const previous = app.lastUpdatedAt || 0;
  app.lastUpdatedAt = updatedAt;
  redrawUpdatedAt(app);
  if (updatedAt > previous) {
    // 帯（TelopBand.vue）の送出の状況を一瞬光らせる
    telopControlsState.flash = true;
    clearTimeout(app.renderFlashTimer);
    app.renderFlashTimer = setTimeout(() => {
      telopControlsState.flash = false;
    }, 800);
  }
  if (!app.renderTicker) {
    app.renderTicker = setInterval(() => {
      redrawUpdatedAt(app);
      refreshStaleness(app);
    }, 1000);
  }
  refreshStaleness(app);

  const previousNow = app.state.renderState?.nowShowing || null;
  const normalizedNow = normalizeNowShowing(now, app);
  // 正規化後のnowShowingを使ってstatus-barを更新
  renderNowShowingSummary(app, normalizedNow, phase);
  if (exists) {
    app.state.renderState = { ...snapshotData, nowShowing: normalizedNow };
  } else {
    app.state.renderState = null;
  }
  if (!areNowShowingEqual(previousNow, normalizedNow) && typeof app.renderQuestions === "function") {
    app.renderQuestions();
  }
}

function normalizeNowShowing(now, app = null) {
  if (!now) return null;
  const uid = String(now.uid || "").trim();
  if (!uid) {
    // 既存データとの互換性: uidがない場合は従来の形式として扱う
    const normalized = {
      name: typeof now.name === "string" ? now.name : String(now.name || ""),
      question: typeof now.question === "string" ? now.question : String(now.question || "")
    };
    if (Object.prototype.hasOwnProperty.call(now, "uid")) {
      normalized.uid = String(now.uid || "");
    }
    if (Object.prototype.hasOwnProperty.call(now, "participantId")) {
      normalized.participantId = String(now.participantId || "");
    }
    if (Object.prototype.hasOwnProperty.call(now, "pickup")) {
      normalized.pickup = Boolean(now.pickup);
    }
    if (Object.prototype.hasOwnProperty.call(now, "sideTelopLeft")) {
      normalized.sideTelopLeft = String(now.sideTelopLeft || "");
    } else if (Object.prototype.hasOwnProperty.call(now, "sideLeft")) {
      normalized.sideTelopLeft = String(now.sideLeft || "");
    }
    if (Object.prototype.hasOwnProperty.call(now, "sideTelopRight")) {
      normalized.sideTelopRight = String(now.sideTelopRight || "");
    } else if (Object.prototype.hasOwnProperty.call(now, "sideRight")) {
      normalized.sideTelopRight = String(now.sideRight || "");
    }
    return normalized;
  }

  // 完全正規化: uidから情報を取得
  const questionsByUid = app?.state?.questionsByUid instanceof Map ? app.state.questionsByUid : new Map();
  const questionRecord = questionsByUid.get(uid);
  const allQuestions = Array.isArray(app?.state?.allQuestions) ? app.state.allQuestions : [];
  const fullQuestion = allQuestions.find((q) => String(q.UID || "") === uid);
  
  const normalized = {
    uid
  };
  
  if (questionRecord) {
    normalized.name = String(questionRecord.name || "").trim();
    normalized.question = String(questionRecord.question || "").trim();
    if (Object.prototype.hasOwnProperty.call(questionRecord, "participantId")) {
      normalized.participantId = String(questionRecord.participantId || "");
    }
    if (Object.prototype.hasOwnProperty.call(questionRecord, "genre")) {
      normalized.genre = String(questionRecord.genre || "");
    }
    // pickupはquestions/normalには存在しないため、questions/pickupの存在確認が必要
    // ただし、通常はallQuestionsから取得可能
    if (fullQuestion) {
      normalized.pickup = isPickUpQuestion(fullQuestion);
    }
  } else if (fullQuestion) {
    // questionsByUidにない場合でも、allQuestionsから情報を取得
    normalized.name = String(fullQuestion["ラジオネーム"] || "").trim();
    normalized.question = String(fullQuestion["質問・お悩み"] || "").trim();
    normalized.pickup = isPickUpQuestion(fullQuestion);
    if (fullQuestion["参加者ID"]) {
      normalized.participantId = String(fullQuestion["参加者ID"] || "");
    }
    if (fullQuestion["ジャンル"]) {
      normalized.genre = String(fullQuestion["ジャンル"] || "");
    }
  } else {
    // 既存データとの互換性: キャッシュにない場合は従来の形式をフォールバック
    normalized.name = typeof now.name === "string" ? now.name : String(now.name || "");
    normalized.question = typeof now.question === "string" ? now.question : String(now.question || "");
    if (Object.prototype.hasOwnProperty.call(now, "participantId")) {
      normalized.participantId = String(now.participantId || "");
    }
    if (Object.prototype.hasOwnProperty.call(now, "pickup")) {
      normalized.pickup = Boolean(now.pickup);
    }
  }

  // sideTelopRightはrender/events/{eventId}/{scheduleId}/sideTelops/rightから取得
  // ただし、既存データとの互換性のため、nowShowingに含まれている場合はそれを使用
  if (Object.prototype.hasOwnProperty.call(now, "sideTelopRight")) {
    normalized.sideTelopRight = String(now.sideTelopRight || "");
  } else if (Object.prototype.hasOwnProperty.call(now, "sideRight")) {
    normalized.sideTelopRight = String(now.sideRight || "");
  }

  return normalized;
}

function areNowShowingEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    (a.uid || "") === (b.uid || "") &&
    (a.participantId || "") === (b.participantId || "") &&
    (a.question || "") === (b.question || "") &&
    (a.name || "") === (b.name || "") &&
    Boolean(a.pickup) === Boolean(b.pickup) &&
    (a.sideTelopLeft || "") === (b.sideTelopLeft || "") &&
    (a.sideTelopRight || "") === (b.sideTelopRight || "")
  );
}

const LAMP_BY_PHASE = { visible: "is-visible", showing: "is-showing", hiding: "is-showing", hidden: "is-hidden", error: "is-error" };

/** 帯のランプと段階の文字を、ディスプレイの表示の段階に合わせます。 */
export function setLamp(app, phase) {
  telopControlsState.lamp = LAMP_BY_PHASE[phase] || "is-hidden";
  telopControlsState.phase = phase || "-";
}

/** 帯の「最後に更新した時刻（何秒前）」を書き直します。 */
export function redrawUpdatedAt(app) {
  if (!app.lastUpdatedAt) {
    telopControlsState.updated = "—";
    return;
  }
  const timeText = new Date(app.lastUpdatedAt).toLocaleTimeString("ja-JP", { hour12: false });
  telopControlsState.updated = `${timeText}（${formatRelative(app.lastUpdatedAt)}）`;
}

/** 30秒以上更新が無ければ、帯のランプを少し古く見せる（事故防止）。 */
export function refreshStaleness(app) {
  const age = app.lastUpdatedAt ? Date.now() - app.lastUpdatedAt : 0;
  telopControlsState.stale = Boolean(app.lastUpdatedAt) && Number.isFinite(age) && age >= 30000;
}

export function refreshRenderSummary(app) {
  const phase = app.state.renderState?.phase || "";
  const storedNow = app.state.renderState?.nowShowing || null;
  renderNowShowingSummary(app, storedNow, phase);
}

/** 帯の「オンエア」の題と質問を書きます（ルビの HTML か、escape した文字）。 */
function renderNowShowingSummary(app, now, phase = "") {
  const dictionaryEntries = Array.isArray(app.dictionaryEntries) ? app.dictionaryEntries : [];
  if (!now) {
    telopControlsState.titleHtml = "（送出なし）";
    telopControlsState.questionHtml = "";
    return;
  }
  const rawName = String(now.name || "");
  const formattedName = formatOperatorName(rawName);
  const baseName = formattedName || rawName;
  const normalizedPickup = baseName.trim().toLowerCase().replace(/\s+/g, "");
  const isPickup = now.pickup === true || normalizedPickup === "pickupquestion";
  if (!baseName) {
    telopControlsState.titleHtml = "—";
  } else if (isPickup) {
    const pickupDisplay = formattedName || baseName || "—";
    telopControlsState.titleHtml = renderRubyHtml(pickupDisplay, dictionaryEntries) || escapeHtml(pickupDisplay);
  } else {
    const nameHtml = renderRubyHtml(baseName, dictionaryEntries);
    telopControlsState.titleHtml = `ラジオネーム：${nameHtml || escapeHtml(baseName)}`;
  }
  const questionText = String(now.question || "");
  telopControlsState.questionHtml = renderRubyHtml(questionText, dictionaryEntries) || escapeHtml(questionText);
}
