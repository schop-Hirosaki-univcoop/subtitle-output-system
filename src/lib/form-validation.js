// form-validation.js: 質問フォームと GL 応募フォームの、送る前の入力の確かめ方です（Vue も DOM も使わない）。
// 返すのは、項目のキー → 出すメッセージ（画面の上から順）。空なら送れる。どこにフォーカスを移すかは部品が決める。
import { ensureString } from "./text.js";
import { GENRE_OPTIONS, MAX_RADIO_NAME_LENGTH, MAX_QUESTION_LENGTH } from "./question-form-constants.js";
import { countGraphemes, normalizeMultiline, sanitizeRadioName } from "./question-form-text.js";
import { CUSTOM_OPTION_VALUE } from "./gl-form-utils.js";

/** HTML の input type="email" が正しいとみなす形（HTML の仕様の valid e-mail address） */
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * 質問フォームの入力を整え、確かめます。
 * @param {{ radioName: string, question: string, genre: string }} input
 * @returns {{ values: { radioName: string, question: string, questionLength: number, genre: string }, errors: Record<string, string> }}
 *   values は整えた値（ラジオネームの空白・質問の改行と前後の空白）
 */
export function validateQuestionForm({ radioName, question, genre }) {
  const values = {
    radioName: sanitizeRadioName(radioName, MAX_RADIO_NAME_LENGTH),
    question: normalizeMultiline(question).trim(),
    questionLength: 0,
    genre: genre || ""
  };
  values.questionLength = countGraphemes(values.question);
  const errors = {};
  if (!values.radioName) errors.radioName = "ラジオネームを入力してください。";
  if (!values.questionLength) errors.question = "質問内容を入力してください。";
  else if (values.questionLength > MAX_QUESTION_LENGTH) errors.question = `質問は${MAX_QUESTION_LENGTH}文字以内で入力してください。`;
  if (!values.genre) errors.genre = "ジャンルを選択してください。";
  else if (!GENRE_OPTIONS.includes(values.genre)) errors.genre = "ジャンルの選択が正しくありません。";
  return { values, errors };
}

/**
 * 学部の下の所属の選び方から、送る所属の並びを作ります。
 * 「その他」を選んだ段は、書いた所属を入れる。所属の段が無く「その他」の欄だけ出ているときは、その欄を入れる。
 * @param {{ levels: Array<{ label?: string, options: Array<{ value: string, label: string }> }>, selections: string[],
 *   customValue: string, customVisible: boolean, customLabel: string }} input
 * @returns {{ path: Array<{ label: string, value: string, displayLabel?: string, isCustom: boolean }>, requiresCustom: boolean, customLabel: string }}
 */
export function buildAcademicPath({ levels, selections, customValue, customVisible, customLabel }) {
  const path = [];
  let requiresCustom = false;
  let label = "";
  levels.forEach((level, depth) => {
    const value = selections[depth] || "";
    if (!value) return;
    if (value === CUSTOM_OPTION_VALUE) {
      requiresCustom = true;
      label = level?.label || label;
      path.push({ label: level?.label || "", value: customValue, isCustom: true });
      return;
    }
    const option = level?.options.find((opt) => opt.value === value);
    path.push({ label: level?.label || "", value: option?.value || value, displayLabel: option?.label || value, isCustom: false });
  });
  if (levels.length === 0 && customVisible) {
    requiresCustom = true;
    label = customLabel;
    path.push({ label: customLabel, value: customValue, isCustom: true });
  }
  return { path, requiresCustom, customLabel: label };
}

/**
 * GL 応募フォームの入力を確かめます（画面の上から順）。
 * @param {{ name: string, phonetic: string, email: string, grade: string, gender: string, faculty: string,
 *   levels: Array<{ label?: string }>, selections: string[], academic: ReturnType<typeof buildAcademicPath>,
 *   customValue: string, customLabel: string, hasSchedules: boolean, shifts: Record<string, boolean>, privacyConsent: boolean }} input
 * @returns {Record<string, string>}
 */
export function validateGlApplication(input) {
  const errors = {};
  if (!ensureString(input.name)) errors.name = "氏名を入力してください。";
  if (!ensureString(input.phonetic)) errors.phonetic = "フリガナを入力してください。";
  const email = ensureString(input.email);
  if (!email) errors.email = "メールアドレスを入力してください。";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "正しいメールアドレスを入力してください。";
  if (!ensureString(input.grade)) errors.grade = "学年を選択してください。";
  if (!ensureString(input.gender)) errors.gender = "性別を選択してください。";
  const faculty = ensureString(input.faculty);
  if (!faculty || faculty === CUSTOM_OPTION_VALUE) errors.faculty = "学部・研究科を選択してください。";
  input.levels.forEach((level, depth) => {
    if (!input.selections[depth]) errors[`academic-${depth}`] = `${ensureString(level?.label) || "所属"}を選択してください。`;
  });
  if (input.academic.requiresCustom && !ensureString(input.customValue)) {
    errors["academic-custom"] = `${input.academic.customLabel || input.customLabel || "所属"}を入力してください。`;
  }
  if (input.hasSchedules && !Object.values(input.shifts).some(Boolean)) errors.shifts = "参加可能な日程にチェックを入れてください。";
  if (!input.privacyConsent) errors["privacy-consent"] = "個人情報の取扱いについて同意してください。";
  return errors;
}
