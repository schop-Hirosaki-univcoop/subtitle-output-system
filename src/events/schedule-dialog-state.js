// schedule-dialog-state.js: 「日程を追加・編集」のダイアログ（ScheduleDialogForm.vue）の状態です。
// 開くときの初めの値は src/events/flow.js の openScheduleDialog が入れ、保存は submitScheduleDialog が行います。
// カレンダーの日付の並べ方・場所の候補・日付の形は、下の関数で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";
import { ensureString } from "../../scripts/shared/text.js";

export const SCHEDULE_DIALOG_KEY = Symbol("schedule-dialog-actions");

/** 日程の追加・編集のダイアログの操作（submit・close）。EventsApp.vue が渡す */
export function useScheduleDialogActions() {
  return inject(SCHEDULE_DIALOG_KEY);
}


function emptyScheduleForm() {
  return { label: "", location: "", date: "", start: "", end: "", recruitGl: true };
}

export const scheduleDialogState = reactive({
  /** "create" か "edit" */
  mode: "create",
  scheduleId: "",
  form: emptyScheduleForm(),
  /** 場所の入力欄の候補 */
  locations: [],
  /** カレンダーに出している月（YYYY-MM） */
  month: "",
  /** 前に選んだ日付（次に「日程を追加」を開いたときの初めの日付にする） */
  lastPickedDate: "",
  error: "",
  submitting: false
});

/** Date を、その地域の日付の YYYY-MM-DD にします。 */
export function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 日付か日時の文字列を、日付の入力欄の形（YYYY-MM-DD）にします。読めなければ空。
 * 日付だけのときはその地域の日付、日時のときはその地域の時刻に直した日付になる。
 */
export function normalizeDateInputValue(value) {
  const raw = ensureString(value);
  if (!raw) {
    return "";
  }
  const parsed = new Date(raw.length <= 10 ? `${raw}T00:00` : raw);
  return Number.isNaN(parsed.getTime()) ? "" : formatDateKey(parsed);
}

/** 日付（YYYY-MM-DD）の月（YYYY-MM）。読めなければ空 */
export function monthOf(dateKey) {
  const normalized = normalizeDateInputValue(dateKey);
  return normalized ? normalized.slice(0, 7) : "";
}

function parseMonth(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(ensureString(monthKey));
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1) : null;
}

/** 月を offset だけずらします（YYYY-MM） */
export function shiftMonth(monthKey, offset) {
  const base = parseMonth(monthKey) || new Date();
  return formatDateKey(new Date(base.getFullYear(), base.getMonth() + offset, 1)).slice(0, 7);
}

const monthFormatter = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });

/** カレンダーの見出し（例「2026年12月」） */
export function monthTitle(monthKey) {
  const date = parseMonth(monthKey);
  return date ? monthFormatter.format(date) : "";
}

/**
 * カレンダーに並べる42日（6週）。月の初めの週の日曜日から始める。
 * @returns {Array<{key:string, day:number, outside:boolean, today:boolean, selected:boolean}>}
 */
export function buildCalendarCells(monthKey, selectedDate = "", todayKey = formatDateKey(new Date())) {
  const first = parseMonth(monthKey) || parseMonth(todayKey.slice(0, 7));
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  const selected = normalizeDateInputValue(selectedDate);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const key = formatDateKey(date);
    return {
      key,
      day: date.getDate(),
      outside: date.getMonth() !== first.getMonth(),
      today: key === todayKey,
      selected: Boolean(selected) && key === selected
    };
  });
}

/**
 * 場所の候補。今までに使った場所・このイベントの日程の場所・入れておく場所をまとめ、重ねずに並べます。
 * @param {Iterable<string>} history
 * @param {Array<{location?:string}>} schedules
 * @param {string} preferred
 */
export function collectLocationOptions(history, schedules, preferred = "") {
  const options = new Set();
  for (const value of history || []) {
    if (ensureString(value)) options.add(ensureString(value));
  }
  for (const schedule of Array.isArray(schedules) ? schedules : []) {
    if (ensureString(schedule?.location)) options.add(ensureString(schedule.location));
  }
  if (ensureString(preferred)) options.add(ensureString(preferred));
  return [...options].sort((a, b) => a.localeCompare(b, "ja", { numeric: true, sensitivity: "base" }));
}

/**
 * 日付を選びます（日付の入力欄に入れたときと、カレンダーを押したとき）。カレンダーの月も、その日付の月にそろえる。
 * 入力欄が空になったときは、今の月に戻す。
 */
export function pickScheduleDate(value) {
  const normalized = normalizeDateInputValue(value);
  scheduleDialogState.form.date = normalized || ensureString(value);
  scheduleDialogState.lastPickedDate = normalized;
  scheduleDialogState.month = monthOf(normalized) || formatDateKey(new Date()).slice(0, 7);
}

/** ダイアログを開く前に、中身を入れ直します。 */
export function prepareScheduleDialog({ mode = "create", scheduleId = "", form = {}, locations = [] } = {}) {
  scheduleDialogState.mode = mode === "edit" ? "edit" : "create";
  scheduleDialogState.scheduleId = ensureString(scheduleId);
  scheduleDialogState.form = { ...emptyScheduleForm(), ...form };
  scheduleDialogState.locations = locations;
  scheduleDialogState.error = "";
  scheduleDialogState.submitting = false;
  pickScheduleDate(scheduleDialogState.form.date);
}
