// faculty-draft.js: 学部・学科設定（FacultiesPanel.vue）で編集する「下書き」と、保存する形との変換です（Vue も DOM も使わない）。
import { ensureString } from "../lib/text.js";
import { normalizeFacultyKind } from "../lib/gl-faculty-utils.js";
//
// 保存する形（normalizeFacultyList と同じ）:
//   { faculty, kind, fallbackLabel, departmentLabel, unitTree: Level|null }  kind は学部・大学院（修士）・大学院（博士）
//   Level  = { label, placeholder, allowCustom, options: Option[] }
//   Option = { label, value, children?: Level }
// 下書き:
//   Faculty = { key, name, kind, root: DraftLevel }（fallbackLabel・departmentLabel は1段目の名前）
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
 * 学部・研究科カードの下書き。
 * 「最上位の階層名」（fallbackLabel：選択肢が無いときの自由入力の欄の名前）は、1段目の名前と同じにする。
 * 以前は別の欄で書き換えられたが、ほとんど同じ値で、2つ並んでいて分かりにくかったため1つにした。
 */
export function draftFaculty(raw = {}) {
  const rootLabel = ensureString(raw?.unitTree?.label) || ensureString(raw?.fallbackLabel) || ensureString(raw?.departmentLabel);
  return {
    key: nextKey(),
    name: ensureString(raw?.faculty),
    kind: normalizeFacultyKind(raw?.kind),
    root: draftLevel(raw?.unitTree, rootLabel || DEFAULT_LEVEL_LABEL)
  };
}

/** 保存した一覧から、下書きを作ります。 */
export function toDraft(faculties) {
  return (Array.isArray(faculties) ? faculties : []).map((entry) => draftFaculty(entry));
}

/** 選択肢の下に階層を足すときの、階層ラベルのおすすめ */
export function suggestNextLabel(currentLabel) {
  const label = ensureString(currentLabel);
  if (!label) return FACULTY_LEVEL_SUGGESTIONS[0];
  // 学科・課程は同じ段（学部のすぐ下）。その下はコース（研究科の専攻の下も）。以前は「学科」の下に「課程」を出していた
  if (label === "学科" || label === "課程" || label === "専攻") return "コース";
  if (label === "コース") return "プログラム";
  if (label.endsWith("学科") || label.endsWith("課程")) return "専攻";
  return label;
}

/** 2回以上出てくる名前（出てきた順、重ならない） */
function duplicatesOf(names) {
  const seen = new Set();
  const repeated = new Set();
  names.forEach((name) => (seen.has(name) ? repeated.add(name) : seen.add(name)));
  return [...repeated];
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
  // 同じ段に同じ名前の選択肢があると、応募フォームで選んだときにどちらか分からない（値は名前そのもの）
  duplicatesOf(options.map((option) => option.label)).forEach((name) => {
    errors.push(`${prefix}${label}に「${name}」が2つ以上あります。名前を分けるか、1つにしてください。`);
  });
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
      errors.push(`${prefix}${ensureString(option.child.label) || "下の段"}の選択肢を追加するか、この段を削除してください。`);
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
    const fallbackLabel = ensureString(draft.root?.label) || DEFAULT_LEVEL_LABEL;
    const unitTree = buildLevel(draft.root, errors, { faculty, levelLabel: fallbackLabel });
    faculties.push({ faculty, kind: normalizeFacultyKind(draft.kind), fallbackLabel, departmentLabel: fallbackLabel, unitTree: unitTree || null });
  });
  // 学部・研究科は名前で探す（応募フォーム・内部スタッフのフォーム・保存する所属）。同じ名前が2つあると、
  // 種別が違っても先のカードの中身が出てしまう（修士と博士で同じ「理工学研究科」にしていて、博士なのに修士の専攻が出た）
  duplicatesOf(faculties.map((entry) => entry.faculty)).forEach((name) => {
    errors.push(`「${name}」という名前のカードが2つ以上あります。修士と博士で分けるときは「（博士前期）」「（博士後期）」のように名前を分けてください。`);
  });
  return { faculties, errors };
}
