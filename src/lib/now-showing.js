// now-showing.js: ディスプレイが表示しているもの（nowShowing）を、テロップ操作の帯に出す形にします（Vue も DOM も Firebase も使わない）。
import { escapeHtml, formatOperatorName, renderRubyHtml } from "./operator-format.js";
import { isPickUpQuestion } from "./question-list-model.js";

const LAMP_BY_PHASE = { visible: "is-visible", showing: "is-showing", hiding: "is-showing", hidden: "is-hidden", error: "is-error" };

/** 表示の段階から、帯のランプ（クラス）と段階の文字 */
export function lampOf(phase) {
  return { lamp: LAMP_BY_PHASE[phase] || "is-hidden", phase: phase || "-" };
}

/**
 * nowShowing（質問の uid だけが入っている）を、名前と質問の入った形にします。名前と質問は、質問（questionsByUid・一覧）から引く。
 * @param {object | null} now
 * @param {{ questionsByUid?: Map<string, object>, allQuestions?: object[] }} questions
 * @returns {{ uid: string, name: string, question: string, genre?: string, pickup?: boolean } | null} uid が無ければ null
 */
export function normalizeNowShowing(now, { questionsByUid = new Map(), allQuestions = [] } = {}) {
  const uid = String(now?.uid || "").trim();
  if (!uid) return null;
  const record = questionsByUid instanceof Map ? questionsByUid.get(uid) : null;
  const row = (Array.isArray(allQuestions) ? allQuestions : []).find((q) => String(q.UID || "") === uid);
  const normalized = { uid, name: "", question: "" };
  if (record) {
    normalized.name = String(record.name || "").trim();
    normalized.question = String(record.question || "").trim();
    if (record.genre) normalized.genre = String(record.genre);
  } else if (row) {
    normalized.name = String(row["ラジオネーム"] || "").trim();
    normalized.question = String(row["質問・お悩み"] || "").trim();
    if (row["ジャンル"]) normalized.genre = String(row["ジャンル"]);
  }
  if (row) normalized.pickup = isPickUpQuestion(row);
  return normalized;
}

/** 表示しているものが同じか（同じなら、質問の一覧は描き直さない） */
export function areNowShowingEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return ["uid", "question", "name"].every((key) => (a[key] || "") === (b[key] || "")) && Boolean(a.pickup) === Boolean(b.pickup);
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
