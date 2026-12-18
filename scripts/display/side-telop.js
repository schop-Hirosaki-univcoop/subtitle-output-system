// side-telop.js: ディスプレイの左右のテロップ（サイドテロップ）に出す文字を決める関数です。
// 画面への反映（DOM）は display.html が行い、ここは文字と状態だけを扱います。

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const trim = (value) => (typeof value === "string" ? value.trim() : "");

function weekdayOf(year, month, day) {
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/**
 * 日程の日付（date）を「2026.1/5(月)」の形にします。読めない形ならそのまま返します。
 * @param {{ date?: string, scheduleDate?: string }} schedule
 * @returns {string}
 */
export function formatScheduleDate(schedule = {}) {
  const normalized = trim(schedule.date || schedule.scheduleDate);
  if (!normalized) return "";
  const match = normalized.match(/^(\d{4})[-/.]?(\d{1,2})[-/.]?(\d{1,2})/);
  if (!match) return normalized;
  const [year, month, day] = match.slice(1).map(Number);
  return `${year}.${month}/${day}(${weekdayOf(year, month, day)})`;
}

/**
 * 「YYYY-MM-DDTHH:mm」（日程の startAt・endAt。ローカル時刻）を分解します。
 * @param {unknown} text
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, weekday: string } | null}
 */
export function parseScheduleDateTime(text) {
  const match = trim(text).match(/^(\d{4})-(\d{2})-(\d{2})[T ]?(\d{2}):(\d{2})/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  return { year, month, day, hour, minute, weekday: weekdayOf(year, month, day) };
}

const formatDateWithWeekday = ({ year, month, day, weekday }) => `${year}.${month}/${day}(${weekday})`;
const formatCrossDateWithWeekday = ({ month, day, weekday }) => `${month}/${day}(${weekday})`;
const formatTime = ({ hour, minute }) => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

/**
 * 日程を「2026.1/5(月) 10:00〜12:00」の形にします（日をまたぐときは終わりにも日付を付ける）。
 * 日時が無ければ日程の表示名（無ければ fallbackLabel）を返します。
 * @param {Record<string, unknown>} schedule questionIntake/schedules/{eventId}/{scheduleId} の値
 * @param {string} [fallbackLabel]
 * @returns {string}
 */
export function formatScheduleText(schedule = {}, fallbackLabel = "") {
  const parsedStart = parseScheduleDateTime(schedule.startAt || schedule.startTime);
  const parsedEnd = parseScheduleDateTime(schedule.endAt || schedule.endTime);
  const dateText = parsedStart ? formatDateWithWeekday(parsedStart) : formatScheduleDate(schedule);
  let dated = dateText;

  if (parsedStart && parsedEnd) {
    const sameDate =
      parsedStart.year === parsedEnd.year && parsedStart.month === parsedEnd.month && parsedStart.day === parsedEnd.day;
    const endText = sameDate ? formatTime(parsedEnd) : `${formatCrossDateWithWeekday(parsedEnd)}${formatTime(parsedEnd)}`;
    dated = `${dateText} ${formatTime(parsedStart)}〜${endText}`.trim();
  } else if (parsedStart || parsedEnd) {
    dated = [dateText, formatTime(parsedStart || parsedEnd)].filter(Boolean).join(" ").trim();
  }

  return dated || trim(schedule.label) || trim(fallbackLabel);
}

/**
 * サイドテロップの文字を、1行目と2行目以降（空白でつなぐ）に分けます。
 * @param {unknown} text
 * @returns {{ primary: string, secondary: string }}
 */
export function splitSideTelopLines(text) {
  const content = String(text || "").trim();
  const lines = content ? content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
  return { primary: lines[0] || "", secondary: lines.slice(1).join(" ") };
}

/**
 * 右のサイドテロップのプリセット（render/events/{eventId}/{scheduleId}/sideTelops）から、選ばれている文字を返します。
 * @param {unknown} presets
 * @param {string} defaultText 選べるものが無いときの文字
 * @returns {string}
 */
export function resolveActiveRightPreset(presets, defaultText) {
  const right = presets && typeof presets === "object" ? presets.right : null;
  const items = Array.isArray(right?.items) ? right.items : [];
  const activeIndex = Number.isInteger(right?.activeIndex) ? right.activeIndex : 0;
  const index = items.length ? Math.min(Math.max(activeIndex, 0), items.length - 1) : 0;
  return trim(items[index] || "") || defaultText;
}

/**
 * 表示する文字を決めます。payload に値があればそれを、空や未指定なら既定の文字（fallback）を使います。
 * payload のキーは sideTelopLeft/sideTelopRight（古い形の sideLeft/sideRight も読む）。
 * @param {Record<string, unknown>} payload
 * @param {{ left: string, right: string }} fallback
 * @returns {{ left: string, right: string }}
 */
export function resolveSideTelops(payload = {}, fallback) {
  const pick = (primaryKey, legacyKey, fallbackText) => {
    const has = (key) => Object.prototype.hasOwnProperty.call(payload, key);
    if (!has(primaryKey) && !has(legacyKey)) {
      return fallbackText;
    }
    const raw = has(primaryKey) ? payload[primaryKey] : payload[legacyKey];
    const normalized = typeof raw === "undefined" ? "" : String(raw ?? "").trim();
    return normalized || fallbackText;
  };
  return {
    left: pick("sideTelopLeft", "sideLeft", fallback.left),
    right: pick("sideTelopRight", "sideRight", fallback.right)
  };
}

/**
 * 既定の文字（fallback）を更新します。空の値では更新しません。
 * いま既定の文字を表示している側だけ、新しい既定の文字に表示を切り替えます（payload に入る）。
 * @param {{ fallback: { left: string, right: string }, active: { left: string, right: string } }} state
 * @param {{ left?: string, right?: string }} next
 * @returns {{ fallback: { left: string, right: string }, payload: Record<string, string> }}
 */
export function updateSideTelopFallback(state, { left, right } = {}) {
  const previous = state.fallback;
  const fallback = {
    left: trim(left) || previous.left,
    right: trim(right) || previous.right
  };
  const payload = {};
  if (state.active.left === previous.left) {
    payload.sideTelopLeft = fallback.left;
  }
  if (state.active.right === previous.right) {
    payload.sideTelopRight = fallback.right;
  }
  return { fallback, payload };
}
