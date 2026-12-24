import { ensureString } from "./text.js";

// 学部・研究科の種別。学年で、応募フォームなどに出す学部・研究科を絞る（学部の学年なら学部だけ、など）。
// 種別が無い（この仕組みより前に保存した）ものは学部として扱う。
export const FACULTY_KINDS = Object.freeze([
  { value: "undergraduate", label: "学部" },
  { value: "master", label: "大学院（修士）" },
  { value: "doctoral", label: "大学院（博士）" }
]);
export const DEFAULT_FACULTY_KIND = "undergraduate";
const FACULTY_KIND_VALUES = new Set(FACULTY_KINDS.map((kind) => kind.value));

/** 保存されている種別を、決まった値にします（知らない値・無いときは学部） */
export function normalizeFacultyKind(value) {
  const kind = ensureString(value);
  return FACULTY_KIND_VALUES.has(kind) ? kind : DEFAULT_FACULTY_KIND;
}

/** 種別の表示名 */
export function facultyKindLabel(value) {
  const kind = normalizeFacultyKind(value);
  return FACULTY_KINDS.find((entry) => entry.value === kind).label;
}

/**
 * 学年から、その学年の人が所属する学部・研究科の種別を決めます。
 * 「1年」〜「6年」は学部、「修士○年」は大学院（修士）、「博士○年」は大学院（博士）。
 * 選んでいない・「その他」などは決めない（null。すべての学部・研究科を出す）。
 */
export function facultyKindForGrade(grade) {
  const value = ensureString(grade);
  if (/^修士/.test(value)) return "master";
  if (/^博士/.test(value)) return "doctoral";
  if (/^[1-6]年$/.test(value)) return "undergraduate";
  return null;
}

/**
 * 学年に合う学部・研究科だけを返します。学年から種別が決まらなければ、すべて返す。
 * keep に渡した学部・研究科は、種別が合わなくても残す（保存済みの内容を編集するとき、選んである欄が空にならないように）。
 */
export function facultiesForGrade(faculties, grade, { keep = "" } = {}) {
  const list = Array.isArray(faculties) ? faculties : [];
  const kind = facultyKindForGrade(grade);
  if (!kind) return list;
  const kept = ensureString(keep);
  return list.filter((entry) => normalizeFacultyKind(entry?.kind) === kind || (kept && ensureString(entry?.faculty) === kept));
}

function normalizeUnitOption(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = ensureString(raw.value ?? raw.label ?? "");
  const label = ensureString(raw.label ?? value);
  if (!label && !value) {
    return null;
  }
  const option = {
    label: label || value,
    value: value || label
  };
  const child = normalizeUnitLevel(raw.children);
  if (child) {
    option.children = child;
  }
  return option;
}

function normalizeUnitLevel(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const label = ensureString(raw.label ?? "");
  const placeholder = ensureString(raw.placeholder ?? "");
  const allowCustom = raw.allowCustom !== false;
  const options = Array.isArray(raw.options) ? raw.options.map(normalizeUnitOption).filter(Boolean) : [];
  if (!options.length) {
    return null;
  }
  return {
    label: label || "所属",
    placeholder: placeholder || `${label || "所属"}を選択してください`,
    allowCustom,
    options
  };
}

export function normalizeFacultyList(source) {
  const list = Array.isArray(source)
    ? source
    : Array.isArray(source?.faculties)
      ? source.faculties
      : [];
  return list
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return null;
      }
      const faculty = ensureString(entry.faculty ?? "");
      if (!faculty) {
        return null;
      }
      const fallbackLabel = ensureString(entry.fallbackLabel ?? entry.departmentLabel ?? "学科") || "学科";
      const normalized = {
        faculty,
        kind: normalizeFacultyKind(entry.kind),
        fallbackLabel,
        departmentLabel: ensureString(entry.departmentLabel ?? fallbackLabel) || fallbackLabel
      };
      const tree = normalizeUnitLevel(entry.unitTree);
      if (tree) {
        normalized.unitTree = tree;
      }
      return normalized;
    })
    .filter(Boolean);
}
