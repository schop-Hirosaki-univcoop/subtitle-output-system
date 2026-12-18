// academic-path.js: 学部の下の所属（学科・課程・専攻・コース…）を順に選ぶ欄の状態です（Vue も DOM も使わない）。
// 学部の一覧（normalizeFacultyList の形）の unitTree を1段ずつたどる。どの段にも「その他」があり、選ぶと自由入力になる。
import { INTERNAL_CUSTOM_OPTION_VALUE } from "../../scripts/events/panels/gl-utils.js";

export const ACADEMIC_CUSTOM_VALUE = INTERNAL_CUSTOM_OPTION_VALUE;

const ensureString = (value) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());

/**
 * @typedef {{ label: string, placeholder: string, allowCustom: boolean, options: Array<{ value: string, label: string, children?: object }> }} AcademicLevel
 * @typedef {{
 *   levels: AcademicLevel[],
 *   selections: string[],
 *   customLabel: string,
 *   customVisible: boolean
 * }} AcademicState
 */

function toLevel(level) {
  const label = ensureString(level?.label) || "所属";
  return {
    label,
    placeholder: ensureString(level?.placeholder) || `${label}を選択してください`,
    allowCustom: level?.allowCustom !== false,
    options: Array.isArray(level?.options)
      ? level.options.map((option) => ({
          value: ensureString(option?.value),
          label: ensureString(option?.label) || ensureString(option?.value),
          children: option?.children || undefined
        }))
      : []
  };
}

/** @returns {AcademicState} */
export function emptyAcademicState() {
  return { levels: [], selections: [], customLabel: "", customVisible: false };
}

/**
 * 学部を選んだときの所属の欄。学部に階層があれば1段目を出し、無ければ自由入力にする。
 * @param {Array<{ faculty: string, unitTree?: object, fallbackLabel?: string }>} faculties
 * @param {string} facultyName
 * @returns {AcademicState}
 */
export function academicStateForFaculty(faculties, facultyName) {
  const name = ensureString(facultyName);
  if (!name || name === ACADEMIC_CUSTOM_VALUE) {
    return emptyAcademicState();
  }
  const entry = (Array.isArray(faculties) ? faculties : []).find((item) => ensureString(item?.faculty) === name);
  if (entry?.unitTree) {
    return { levels: [toLevel(entry.unitTree)], selections: [""], customLabel: "", customVisible: false };
  }
  return {
    levels: [],
    selections: [],
    customLabel: ensureString(entry?.fallbackLabel) || "所属",
    customVisible: true
  };
}

/**
 * ある段で選んだとき。その段より下を消し、選んだものに下の段があれば出す。「その他」なら自由入力にする。
 * @param {AcademicState} state
 * @param {number} depth
 * @param {string} value
 * @returns {AcademicState}
 */
export function selectAcademicLevel(state, depth, value) {
  const levels = state.levels.slice(0, depth + 1);
  const selections = state.selections.slice(0, depth + 1);
  selections[depth] = ensureString(value);
  const level = levels[depth];
  if (!level || !selections[depth]) {
    return { levels, selections, customLabel: "", customVisible: false };
  }
  if (selections[depth] === ACADEMIC_CUSTOM_VALUE) {
    return { levels, selections, customLabel: level.label, customVisible: true };
  }
  const option = level.options.find((item) => item.value === selections[depth]);
  if (option?.children) {
    levels.push(toLevel(option.children));
    selections.push("");
  }
  return { levels, selections, customLabel: "", customVisible: false };
}

/**
 * 保存されている所属（academicPath・department）から、欄の状態を作り直します（編集のとき）。
 * @param {Array} faculties
 * @param {{ faculty?: string, academicPath?: Array<{ value?: string, isCustom?: boolean }|string>, department?: string }} application
 * @returns {{ state: AcademicState, customValue: string }}
 */
export function restoreAcademicState(faculties, application) {
  let state = academicStateForFaculty(faculties, application?.faculty);
  let customValue = "";
  const path = Array.isArray(application?.academicPath) ? application.academicPath : [];
  path.forEach((segment, depth) => {
    if (!state.levels[depth]) return;
    const value = ensureString(segment && typeof segment === "object" ? segment.value : segment);
    if (segment && typeof segment === "object" && segment.isCustom) {
      state = selectAcademicLevel(state, depth, ACADEMIC_CUSTOM_VALUE);
      customValue = value;
    } else {
      state = selectAcademicLevel(state, depth, value);
    }
  });
  // 階層の無い学部（自由入力だけ）なら、保存されている最後の所属を入力欄に戻す
  if (!state.levels.length && state.customVisible && path.length) {
    const last = path[path.length - 1];
    customValue = ensureString(last && typeof last === "object" ? last.value : last);
  }
  if (!path.length) {
    const department = ensureString(application?.department);
    if (department && state.levels.length) {
      state = selectAcademicLevel(state, 0, ACADEMIC_CUSTOM_VALUE);
      customValue = department;
    } else if (department && state.customVisible) {
      customValue = department;
    }
  }
  return { state, customValue };
}

/**
 * 選んだ所属を、保存する形（academicPath と、いちばん下の所属 department）にします。足りなければ error を返す。
 * @param {AcademicState} state
 * @param {string} customValue
 * @returns {{ academicPath: Array<{ label: string, value: string, display: string, isCustom: boolean }>, department: string }
 *   | { error: string, focus: { depth: number } | "custom" }}
 */
export function collectAcademicPath(state, customValue) {
  const custom = ensureString(customValue);
  const academicPath = [];
  for (let depth = 0; depth < state.levels.length; depth += 1) {
    const level = state.levels[depth];
    const value = state.selections[depth] || "";
    if (!value) {
      return { error: `${level.label}を選択してください。`, focus: { depth } };
    }
    if (value === ACADEMIC_CUSTOM_VALUE) {
      if (!custom) return { error: `${level.label}を入力してください。`, focus: "custom" };
      academicPath.push({ label: level.label, value: custom, display: custom, isCustom: true });
      break;
    }
    const option = level.options.find((item) => item.value === value);
    academicPath.push({ label: level.label, value, display: option?.label || value, isCustom: false });
  }
  if (!state.levels.length && state.customVisible) {
    if (!custom) return { error: `${state.customLabel || "所属"}を入力してください。`, focus: "custom" };
    academicPath.push({ label: state.customLabel || "所属", value: custom, display: custom, isCustom: true });
  }
  if (!academicPath.length) {
    return { error: "所属情報を選択してください。", focus: { depth: 0 } };
  }
  return { academicPath, department: academicPath[academicPath.length - 1].value };
}
