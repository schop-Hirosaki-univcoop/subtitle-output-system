// legacy-readers.mjs: 古い形のデータを読んでいた、以前の画面の読み方（2026-12-19 の main からそのまま写したもの）。
// code.gs の migrateLegacyData_ が、古い形を「以前の画面に見えていたとおり」に変えることを確かめるためだけに使う。
import { ensureString } from "../../src/lib/text.js";
import { parseTimestamp } from "../../src/lib/gl-form-utils.js";

const MAX_TEAM_COUNT = 50;

export function createUnitTreeFromArray(list, label) {
  if (!Array.isArray(list)) return null;
  const values = list.map(ensureString).filter(Boolean);
  if (!values.length) return null;
  const normalizedLabel = ensureString(label) || "学科";
  return {
    label: normalizedLabel,
    placeholder: `${normalizedLabel}を選択してください`,
    allowCustom: true,
    options: values.map((value) => ({
      value,
      label: value,
      children: null
    }))
  };
}

export function parseUnitOption(raw, fallbackValue) {
  if (typeof raw === "string" || typeof raw === "number") {
    const value = ensureString(raw);
    if (!value) return null;
    return { value, label: value, children: null };
  }
  if (!raw || typeof raw !== "object") return null;
  const value = ensureString(raw.value ?? raw.id ?? raw.code ?? fallbackValue ?? raw.label ?? raw.name ?? "");
  const label = ensureString(raw.label ?? raw.name ?? value);
  if (!value && !label) return null;
  const childLabel = ensureString(raw.childLabel ?? raw.nextLabel ?? "");
  const childSource = raw.children ?? raw.next ?? raw.units ?? null;
  let children = null;
  if (childSource) {
    children = parseUnitLevel(childSource, childLabel || undefined);
  }
  return {
    value: value || label,
    label: label || value,
    children
  };
}

export function parseUnitLevel(raw, fallbackLabel) {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    const options = raw
      .map((item, index) => parseUnitOption(item, String(index)))
      .filter(Boolean);
    if (!options.length) return null;
    const label = ensureString(fallbackLabel) || "所属";
    return {
      label,
      placeholder: `${label}を選択してください`,
      allowCustom: true,
      options
    };
  }
  if (typeof raw !== "object") return null;
  const label =
    ensureString(raw.label ?? raw.name ?? raw.title ?? raw.type ?? fallbackLabel) || "学科";
  const placeholder =
    ensureString(raw.placeholder ?? raw.hint ?? "") || `${label}を選択してください`;
  const allowCustom = raw.allowCustom !== false;
  const source =
    raw.options ??
    raw.values ??
    raw.items ??
    raw.list ??
    raw.departments ??
    raw.choices ??
    null;
  let options = [];
  if (Array.isArray(source)) {
    options = source.map((item, index) => parseUnitOption(item, String(index))).filter(Boolean);
  } else if (source && typeof source === "object") {
    options = Object.entries(source)
      .map(([key, item]) => parseUnitOption(item, key))
      .filter(Boolean);
  }
  if (!options.length && Array.isArray(raw.children)) {
    options = raw.children.map((item, index) => parseUnitOption(item, String(index))).filter(Boolean);
  }
  if (!options.length) return null;
  return {
    label,
    placeholder,
    allowCustom,
    options
  };
}

export function parseFaculties(raw) {
  if (!raw || typeof raw !== "object") return [];
  const entries = Array.isArray(raw) ? raw : Object.values(raw);
  return entries
    .map((entry) => {
      if (typeof entry === "string" || typeof entry === "number") {
        const facultyName = ensureString(entry);
        if (!facultyName) return null;
        return {
          faculty: facultyName,
          unitTree: null,
          fallbackLabel: "学科"
        };
      }
      const faculty = ensureString(entry?.faculty ?? entry?.name ?? "");
      if (!faculty) return null;
      const unitLabel = ensureString(entry?.departmentLabel ?? entry?.unitLabel ?? "");
      const hierarchySource = entry?.units ?? entry?.unitTree ?? entry?.hierarchy ?? null;
      let unitTree = parseUnitLevel(hierarchySource, unitLabel || "学科");
      if (!unitTree) {
        const departments = Array.isArray(entry?.departments)
          ? entry.departments.map(ensureString).filter(Boolean)
          : [];
        unitTree = createUnitTreeFromArray(departments, unitLabel || "学科");
      }
      const fallbackLabel = unitLabel || unitTree?.label || "学科";
      return {
        faculty,
        unitTree,
        fallbackLabel
      };
    })
    .filter(Boolean);
}

export function parseSchedules(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((schedule) => ({
        id: ensureString(schedule?.id),
        label: ensureString(schedule?.label || schedule?.date || schedule?.id),
        date: ensureString(schedule?.date),
        startAt: parseTimestamp(schedule?.startAt),
        endAt: parseTimestamp(schedule?.endAt),
        recruitGl: schedule?.recruitGl !== false
      }))
      .filter((entry) => entry.id);
  }
  if (typeof raw === "object") {
    return Object.entries(raw)
      .map(([id, schedule]) => {
        const scheduleId = ensureString(schedule?.id) || ensureString(id);
        return {
          id: scheduleId,
          label: ensureString(schedule?.label || schedule?.date || scheduleId || id),
          date: ensureString(schedule?.date || schedule?.startAt || ""),
          startAt: parseTimestamp(schedule?.startAt),
          endAt: parseTimestamp(schedule?.endAt),
          recruitGl: schedule?.recruitGl !== false
        };
      })
      .filter((entry) => entry.id);
  }
  return [];
}

export function sanitizeTeamList(source) {
  if (!source) {
    return [];
  }
  const list = Array.isArray(source)
    ? source
    : Array.isArray(source?.teams)
      ? source.teams
      : [];
  return list
    .map((team) => ensureString(team))
    .map((team) => team.trim())
    .filter((team, index, array) => Boolean(team) && array.indexOf(team) === index)
    .slice(0, MAX_TEAM_COUNT);
}

export function buildSequentialTeams(count = 0) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.min(MAX_TEAM_COUNT, Math.floor(count))) : 0;
  if (safeCount <= 0) {
    return [];
  }
  const teams = [];
  for (let index = 1; index <= safeCount; index += 1) {
    teams.push(`${index}班`);
  }
  return teams;
}

export function getScheduleTeams(config, scheduleId) {
  const id = ensureString(scheduleId);
  const defaultTeams = sanitizeTeamList(config?.defaultTeams || config?.teams || []);
  if (!id) {
    return defaultTeams;
  }
  const scheduleTeams = config?.scheduleTeams && typeof config.scheduleTeams === "object"
    ? config.scheduleTeams[id]
    : null;
  const explicitTeams = sanitizeTeamList(scheduleTeams?.teams || scheduleTeams);
  if (explicitTeams.length) {
    return explicitTeams;
  }
  const teamCount = Number.isFinite(scheduleTeams?.teamCount)
    ? Math.max(0, Math.min(MAX_TEAM_COUNT, Math.floor(scheduleTeams.teamCount)))
    : null;
  if (teamCount !== null) {
    return buildSequentialTeams(teamCount);
  }
  return defaultTeams;
}

export function normalizeAssignmentEntry(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const status = ensureString(raw.status);
  const teamId = ensureString(raw.teamId);
  if (!status && !teamId) {
    return null;
  }
  return {
    status: status || (teamId ? "team" : ""),
    teamId,
    updatedAt: Number(raw.updatedAt) || 0,
    updatedByUid: ensureString(raw.updatedByUid),
    updatedByName: ensureString(raw.updatedByName)
  };
}

export function normalizeAssignmentSnapshot(snapshot = {}) {
  const map = new Map();
  if (!snapshot || typeof snapshot !== "object") {
    return map;
  }
  const ensureEntry = (glId) => {
    const id = ensureString(glId);
    if (!id) {
      return null;
    }
    if (!map.has(id)) {
      map.set(id, { fallback: null, schedules: new Map() });
    }
    return map.get(id) || null;
  };

  Object.entries(snapshot).forEach(([outerKey, outerValue]) => {
    if (!outerValue || typeof outerValue !== "object") {
      return;
    }
    const legacyEntry = normalizeAssignmentEntry(outerValue);
    if (legacyEntry) {
      const entry = ensureEntry(outerKey);
      if (!entry) {
        return;
      }
      entry.fallback = legacyEntry;
      const excludedKeys = new Set(["status", "teamId", "updatedAt", "updatedByUid", "updatedByName", "schedules"]);
      const scheduleSource = outerValue?.schedules && typeof outerValue.schedules === "object"
        ? outerValue.schedules
        : outerValue;
      Object.entries(scheduleSource || {}).forEach(([scheduleId, scheduleValue]) => {
        if (excludedKeys.has(scheduleId)) {
          return;
        }
        const normalized = normalizeAssignmentEntry(scheduleValue);
        if (!normalized) {
          return;
        }
        const key = ensureString(scheduleId);
        if (!key) {
          return;
        }
        entry.schedules.set(key, normalized);
      });
      if (outerValue?.schedules && typeof outerValue.schedules === "object") {
        Object.entries(outerValue.schedules).forEach(([scheduleId, scheduleValue]) => {
          const normalized = normalizeAssignmentEntry(scheduleValue);
          if (!normalized) {
            return;
          }
          const key = ensureString(scheduleId);
          if (!key) {
            return;
          }
          entry.schedules.set(key, normalized);
        });
      }
      return;
    }

    const scheduleId = ensureString(outerKey);
    if (!scheduleId) {
      return;
    }
    Object.entries(outerValue).forEach(([glId, assignmentValue]) => {
      const normalized = normalizeAssignmentEntry(assignmentValue);
      if (!normalized) {
        return;
      }
      const entry = ensureEntry(glId);
      if (!entry) {
        return;
      }
      entry.schedules.set(scheduleId, normalized);
    });
  });
  return map;
}

export function getAssignmentForSchedule(assignments, glId, scheduleId) {
  const entry = glId && assignments instanceof Map ? assignments.get(glId) : null;
  if (!entry) return null;
  const key = ensureString(scheduleId);
  if (key && entry.schedules instanceof Map && entry.schedules.has(key)) {
    return entry.schedules.get(key) || null;
  }
  return entry.fallback || null;
}
