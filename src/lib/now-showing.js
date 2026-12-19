// now-showing.js: ディスプレイが表示しているもの（nowShowing）を、テロップ操作の帯に出す形にします（Vue も DOM も Firebase も使わない）。
import { escapeHtml, formatOperatorName, renderRubyHtml } from "./operator-format.js";
import { isPickUpQuestion } from "./question-list-model.js";

const LAMP_BY_PHASE = { visible: "is-visible", showing: "is-showing", hiding: "is-showing", hidden: "is-hidden", error: "is-error" };

/** 表示の段階から、帯のランプ（クラス）と段階の文字 */
export function lampOf(phase) {
  return { lamp: LAMP_BY_PHASE[phase] || "is-hidden", phase: phase || "-" };
}

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** 右サイドテロップは、以前は nowShowing に入れていた（古いデータ） */
function copySideTelops(now, target, { left = false } = {}) {
  if (left) {
    if (has(now, "sideTelopLeft")) target.sideTelopLeft = String(now.sideTelopLeft || "");
    else if (has(now, "sideLeft")) target.sideTelopLeft = String(now.sideLeft || "");
  }
  if (has(now, "sideTelopRight")) target.sideTelopRight = String(now.sideTelopRight || "");
  else if (has(now, "sideRight")) target.sideTelopRight = String(now.sideRight || "");
}

/**
 * nowShowing を、名前と質問の入った形にします。
 * 今は uid だけが書かれるので、質問（questionsByUid・一覧）から引く。uid の無い古いデータは、書かれているものを使う。
 * @param {object | null} now
 * @param {{ questionsByUid?: Map<string, object>, allQuestions?: object[] }} questions
 */
export function normalizeNowShowing(now, { questionsByUid = new Map(), allQuestions = [] } = {}) {
  if (!now) return null;
  const uid = String(now.uid || "").trim();
  if (!uid) {
    const legacy = { name: String(now.name ?? ""), question: String(now.question ?? "") };
    if (has(now, "uid")) legacy.uid = String(now.uid || "");
    if (has(now, "participantId")) legacy.participantId = String(now.participantId || "");
    if (has(now, "pickup")) legacy.pickup = Boolean(now.pickup);
    copySideTelops(now, legacy, { left: true });
    return legacy;
  }
  const record = questionsByUid instanceof Map ? questionsByUid.get(uid) : null;
  const row = (Array.isArray(allQuestions) ? allQuestions : []).find((q) => String(q.UID || "") === uid);
  const normalized = { uid };
  if (record) {
    normalized.name = String(record.name || "").trim();
    normalized.question = String(record.question || "").trim();
    if (has(record, "participantId")) normalized.participantId = String(record.participantId || "");
    if (has(record, "genre")) normalized.genre = String(record.genre || "");
    if (row) normalized.pickup = isPickUpQuestion(row);
  } else if (row) {
    normalized.name = String(row["ラジオネーム"] || "").trim();
    normalized.question = String(row["質問・お悩み"] || "").trim();
    normalized.pickup = isPickUpQuestion(row);
    if (row["参加者ID"]) normalized.participantId = String(row["参加者ID"]);
    if (row["ジャンル"]) normalized.genre = String(row["ジャンル"]);
  } else {
    normalized.name = String(now.name ?? "");
    normalized.question = String(now.question ?? "");
    if (has(now, "participantId")) normalized.participantId = String(now.participantId || "");
    if (has(now, "pickup")) normalized.pickup = Boolean(now.pickup);
  }
  copySideTelops(now, normalized);
  return normalized;
}

/** 表示しているものが同じか（同じなら、質問の一覧は描き直さない） */
export function areNowShowingEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return ["uid", "participantId", "question", "name", "sideTelopLeft", "sideTelopRight"].every((key) => (a[key] || "") === (b[key] || "")) &&
    Boolean(a.pickup) === Boolean(b.pickup);
}

/**
 * 帯の「オンエア」の題と質問（ルビの HTML か、escape した文字）。
 * @param {object | null} now normalizeNowShowing の結果
 * @param {Array<{ term: string, ruby: string }>} dictionaryEntries 有効な辞書の語句
 */
export function nowShowingSummary(now, dictionaryEntries = []) {
  if (!now) return { titleHtml: "（送出なし）", questionHtml: "" };
  const rawName = String(now.name || "");
  const formattedName = formatOperatorName(rawName);
  const baseName = formattedName || rawName;
  const isPickup = now.pickup === true || baseName.trim().toLowerCase().replace(/\s+/g, "") === "pickupquestion";
  let titleHtml;
  if (!baseName) {
    titleHtml = "—";
  } else if (isPickup) {
    titleHtml = renderRubyHtml(baseName, dictionaryEntries) || escapeHtml(baseName);
  } else {
    titleHtml = `ラジオネーム：${renderRubyHtml(baseName, dictionaryEntries) || escapeHtml(baseName)}`;
  }
  const questionText = String(now.question || "");
  return { titleHtml, questionHtml: renderRubyHtml(questionText, dictionaryEntries) || escapeHtml(questionText) };
}
