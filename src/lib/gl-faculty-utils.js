import { ensureString } from "./text.js";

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
