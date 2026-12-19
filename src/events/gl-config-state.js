// gl-config-state.js: GL リストのパネル（GlPanel.vue）の「表示モードのタブ」と「募集設定」の状態です。
// GlToolManager が読み込んだ設定を入れ、Vue が描きます。入力の確かめと班の数の知らせは、ここの関数で行う（Vue も DOM も使わない）。
import { reactive, inject } from "vue";
import {
  MAX_TEAM_COUNT,
  toDateTimeLocalString,
  toTimestamp,
  parseTeamCount,
  deriveTeamCountFromConfig
} from "../../scripts/events/panels/gl-utils.js";

export const GL_CONFIG_KEY = Symbol("gl-config-actions");
export const GL_PANEL_TABS = [
  { id: "config", label: "募集設定" },
  { id: "applications", label: "応募一覧" }
];

/** 空の募集設定のフォーム。scheduleTeams は日程の ID ごとの班の数（入力のままの文字列）。 */
export function emptyConfigForm() {
  return { startAt: "", endAt: "", teamCount: "", scheduleTeams: {} };
}

/** 日程ごとの班の設定から、班の数を取り出します（設定が無ければ null）。 */
export function overrideTeamCount(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (Number.isFinite(entry.teamCount)) {
    return Math.max(0, Math.min(MAX_TEAM_COUNT, Math.floor(Number(entry.teamCount))));
  }
  if (Array.isArray(entry.teams)) return deriveTeamCountFromConfig(entry.teams);
  return null;
}

/** 読み込んだ設定を、フォームに入れる形にします。 */
export function configFormFromConfig(config) {
  const form = emptyConfigForm();
  if (!config || typeof config !== "object") return form;
  form.startAt = toDateTimeLocalString(config.startAt);
  form.endAt = toDateTimeLocalString(config.endAt);
  const teamCount = deriveTeamCountFromConfig(config.defaultTeams || config.teams || []);
  form.teamCount = teamCount > 0 ? String(teamCount) : "";
  const scheduleTeams = config.scheduleTeams && typeof config.scheduleTeams === "object" ? config.scheduleTeams : {};
  Object.entries(scheduleTeams).forEach(([scheduleId, entry]) => {
    const count = overrideTeamCount(entry);
    if (Number.isFinite(count)) form.scheduleTeams[scheduleId] = String(count);
  });
  return form;
}

/** 日程の行に添える知らせです。override は入力した班の数、defaultCount は上の「班の数」。 */
export function scheduleTeamNote(override, defaultCount) {
  const text = typeof override === "string" ? override.trim() : override == null ? "" : String(override).trim();
  const { count, error } = parseTeamCount(text);
  if (text && !error) {
    return count > 0 ? `${count}班を自動生成します。` : "この日程では班を作成しません。";
  }
  return defaultCount > 0 ? `未入力の場合は${defaultCount}班で自動生成されます。` : "未入力の場合は班を作成しません。";
}

/**
 * 保存する前にフォームを確かめます。
 * 通れば { startAt, endAt, teamCount, scheduleCounts }、だめなら { error, focus }。
 * focus は入力欄の id。scheduleCounts は日程の ID ごとの班の数（空欄の日程は入れない）。
 */
export function validateConfigForm(form, scheduleIds = []) {
  const startAt = toTimestamp(form?.startAt || "");
  const endAt = toTimestamp(form?.endAt || "");
  if (startAt !== null && endAt !== null && startAt > endAt) {
    return { error: "募集の終了日時は、開始日時より後にしてください。", focus: "gl-period-end" };
  }
  const { count: teamCount, error: teamError } = parseTeamCount(form?.teamCount);
  if (teamError) {
    return { error: teamError, focus: "gl-team-count" };
  }
  const scheduleCounts = {};
  for (const scheduleId of scheduleIds) {
    const raw = form?.scheduleTeams?.[scheduleId];
    const { count, error } = parseTeamCount(raw);
    if (error) {
      return { error, focus: scheduleTeamInputId(scheduleId) };
    }
    if (String(raw ?? "").trim()) scheduleCounts[scheduleId] = count;
  }
  return { startAt, endAt, teamCount, scheduleCounts };
}

/** 日程ごとの班の数の入力欄の id。 */
export function scheduleTeamInputId(scheduleId) {
  return `gl-schedule-team-${scheduleId}`;
}

export const glConfigState = reactive({
  /** 表示モード（config・applications） */
  tab: "config",
  hasEvent: false,
  busy: false,
  status: { message: "", variant: "info" },
  /** コピーの結果を読み上げる文（見た目には出さない） */
  copyAnnouncement: "",
  form: emptyConfigForm(),
  /** 日程ごとの班の数の欄に出す日程 [{ id, label, date }] */
  schedules: [],
  /** 上の「班の数」で使っている班の数（日程の欄が空欄のときの知らせに使う） */
  defaultTeamCount: 0
});

/** @returns {{
 *   setTab: (tab: string) => void,
 *   changeTeamCount: () => void,
 *   changeScheduleTeam: (scheduleId: string) => void,
 *   save: () => void,
 *   copyUrl: () => void
 * }} */
export function useGlConfigActions() {
  return inject(GL_CONFIG_KEY);
}
