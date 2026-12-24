// faculty-draft.js: 学部・学科設定（FacultiesPanel.vue）で編集する「下書き」と、保存する形との変換です（Vue も DOM も使わない）。
import { ensureString } from "../lib/text.js";
import { normalizeFacultyKind } from "../lib/gl-faculty-utils.js";
//
// 保存する形（normalizeFacultyList と同じ）:
//   { faculty, kind, fallbackLabel, departmentLabel, unitTree: Level|null }  kind は学部・大学院（修士）・大学院（博士）
//   Level  = { label, placeholder, allowCustom, options: Option[] }
//   Option = { label, value, children?: Level }
// 下書き:
//   Faculty = { key, name, kind, fallback, fallbackEdited, root: DraftLevel }
//   DraftLevel  = { key, label, allowCustom, options: DraftOption[] }
//   DraftOption = { key, label, child: DraftLevel|null }

export const FACULTY_LEVEL_SUGGESTIONS = ["学科", "課程", "専攻", "コース", "プログラム", "領域"];

const DEFAULT_LEVEL_LABEL = "学科";


let keySeed = 0;
/** 画面の行を見分けるための鍵（保存はしない） */
export function nextKey() {
  keySeed += 1;
  return `f${keySeed}`;
}

/** 階層の下書き */
export function draftLevel(raw = {}, fallbackLabel = "") {
  return {
    key: nextKey(),
    label: ensureString(raw?.label) || ensureString(fallbackLabel) || DEFAULT_LEVEL_LABEL,
    allowCustom: raw?.allowCustom !== false,
    options: (Array.isArray(raw?.options) ? raw.options : []).map((option) => draftOption(option))
  };
}

/** 選択肢の下書き */
export function draftOption(raw = {}) {
  return {
    key: nextKey(),
    label: ensureString(raw?.label),
    child: raw?.children ? draftLevel(raw.children) : null
  };
}

/**
 * 学部カードの下書き。
 * 「最上位の階層名」は、自分で書き換えていなければ、最上位の階層ラベルに合わせる（fallbackEdited）。
 */
export function draftFaculty(raw = {}) {
  const rootLabelFromTree = ensureString(raw?.unitTree?.label || raw?.departmentLabel);
  const fallback = ensureString(raw?.fallbackLabel) || rootLabelFromTree || DEFAULT_LEVEL_LABEL;
  const root = draftLevel(raw?.unitTree, rootLabelFromTree || fallback);
  // 階層ラベルと違うときだけ「自分で書き換えた」とする（前は保存した階層ラベルと比べていたので、新しいカードでは合わせなかった）
  const fallbackEdited = fallback !== root.label;
  return {
    key: nextKey(),
    name: ensureString(raw?.faculty),
    kind: normalizeFacultyKind(raw?.kind),
    fallback: fallbackEdited ? fallback : root.label || DEFAULT_LEVEL_LABEL,
    fallbackEdited,
    root
  };
}

/** 保存した一覧から、下書きを作ります。 */
export function toDraft(faculties) {
  return (Array.isArray(faculties) ? faculties : []).map((entry) => draftFaculty(entry));
}

/** 最上位の階層ラベルを変えたとき：自分で書き換えていなければ、最上位の階層名も合わせる */
export function syncFallbackFromRoot(faculty) {
  if (!faculty.fallbackEdited) {
    faculty.fallback = ensureString(faculty.root.label) || DEFAULT_LEVEL_LABEL;
  }
}

/** 最上位の階層名を書き換えたとき：空にしたら階層ラベルに戻し、違う名前なら「自分で書き換えた」とする */
export function editFallback(faculty, value) {
  const label = ensureString(faculty.root.label);
  if (!value) {
    faculty.fallbackEdited = false;
    faculty.fallback = label || DEFAULT_LEVEL_LABEL;
    return;
  }
  faculty.fallback = value;
  faculty.fallbackEdited = value !== label;
}

/** 選択肢の下に階層を足すときの、階層ラベルのおすすめ */
export function suggestNextLabel(currentLabel) {
  const label = ensureString(currentLabel);
  if (!label) return FACULTY_LEVEL_SUGGESTIONS[0];
  const index = FACULTY_LEVEL_SUGGESTIONS.indexOf(label);
  if (index >= 0 && index < FACULTY_LEVEL_SUGGESTIONS.length - 1) return FACULTY_LEVEL_SUGGESTIONS[index + 1];
  if (label.endsWith("学科") || label.endsWith("課程")) return "専攻";
  return label;
}

function buildLevel(level, errors, meta) {
  if (!level) return null;
  const label = ensureString(level.label) || ensureString(meta.levelLabel) || "所属";
  const prefix = meta.faculty ? `「${meta.faculty}」の` : "";
  const options = level.options
    .map((option) => buildOption(option, errors, { faculty: meta.faculty, levelLabel: label }))
    .filter(Boolean);
  if (!options.length) {
    if (level.options.length) {
      errors.push(`${prefix}${label}の選択肢を入力してください。`);
    }
    return null;
  }
  return { label, placeholder: `${label}を選択してください`, allowCustom: level.allowCustom !== false, options };
}

function buildOption(option, errors, meta) {
  const label = ensureString(option.label);
  const prefix = meta.faculty ? `「${meta.faculty}」の` : "";
  if (!label) {
    errors.push(`${prefix}${ensureString(meta.levelLabel) || "所属"}の選択肢名を入力してください。`);
    return null;
  }
  const payload = { label, value: label };
  if (option.child) {
    const child = buildLevel(option.child, errors, { faculty: meta.faculty });
    if (child) {
      payload.children = child;
    } else if (!option.child.options.length) {
      errors.push(`${prefix}${ensureString(option.child.label) || "下位階層"}の選択肢を追加するか、階層を削除してください。`);
    }
  }
  return payload;
}

/**
 * 下書きから、保存する形を作ります。足りない所は errors に入れる（上から順）。
 * @returns {{ faculties: Array<object>, errors: string[] }}
 */
export function fromDraft(drafts) {
  const faculties = [];
  const errors = [];
  (Array.isArray(drafts) ? drafts : []).forEach((draft, index) => {
    const faculty = ensureString(draft.name);
    if (!faculty) {
      errors.push(`カード${index + 1}の学部・研究科名を入力してください。`);
      return;
    }
    const fallbackLabel = ensureString(draft.fallback) || DEFAULT_LEVEL_LABEL;
    const unitTree = buildLevel(draft.root, errors, { faculty, levelLabel: fallbackLabel });
    faculties.push({ faculty, kind: normalizeFacultyKind(draft.kind), fallbackLabel, departmentLabel: fallbackLabel, unitTree: unitTree || null });
  });
  return { faculties, errors };
}
