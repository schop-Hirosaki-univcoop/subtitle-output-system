// schedule-conflict-state.js: 日程の競合のダイアログ（ScheduleConflictForm.vue）の状態です。
// 判定と GAS への依頼は scripts/events/managers/schedule-conflict-manager.js が行い、ここに中身を入れます。
// 説明の文・選択肢・在席の並べ方は、下の関数で決める（Vue も DOM も使わない）。
import { reactive, inject } from "vue";
import { ensureString } from "../../scripts/shared/text.js";

export const SCHEDULE_CONFLICT_KEY = Symbol("schedule-conflict-actions");

/** 日程の競合のダイアログの操作（submit）。src/events/mount.js が渡す */
export function useScheduleConflictActions() {
  return inject(SCHEDULE_CONFLICT_KEY);
}

/** ディスプレイの日程に合わせる */
export const CHOICE_FOLLOW = "follow";
/** ディスプレイを自分の日程に切り替える */
export const CHOICE_SWITCH = "switch";
/** この日程のテロップ操作をやめる（日程の確定を外す。イベントのツールはそのまま使える） */
export const CHOICE_RELEASE = "release";

export const scheduleConflictState = reactive({
  /** ディスプレイが表示している日程（例「1日目（10:00〜12:00）」）。まだ描いていなければ空 */
  displayText: "",
  /** 自分がテロップ操作に選んだ日程 */
  selfText: "",
  /** ディスプレイの日程を設定した人 */
  lockedBy: "",
  /** @type {Array<{key:string, label:string, members:Array<{key:string, name:string, isSelf:boolean}>}>} */
  presence: [],
  choice: CHOICE_FOLLOW,
  error: "",
  submitting: false
});

/** ダイアログの説明の文 */
export function conflictDescription({ displayText = "", selfText = "", lockedBy = "" } = {}) {
  if (!displayText) {
    return "ディスプレイが表示している日程と、あなたがテロップ操作に選んだ日程が異なります。";
  }
  const byline = lockedBy ? `（${lockedBy} さんが設定）` : "";
  return `ディスプレイは「${displayText}」${byline}を表示しています。あなたがテロップ操作に選んだ日程は「${selfText}」です。どうしますか？`;
}

/** 選べる対応（上から順に並べる。はじめは1つ目を選んでおく） */
export function conflictChoices({ displayText = "", selfText = "" } = {}) {
  return [
    {
      value: CHOICE_FOLLOW,
      title: `ディスプレイの日程「${displayText}」に合わせる`,
      description: "あなたのテロップ操作の日程を、ディスプレイが表示している日程に切り替えます。"
    },
    {
      value: CHOICE_SWITCH,
      title: `ディスプレイを「${selfText}」に切り替える`,
      description: "ディスプレイの表示が切り替わります。ほかのオペレーターにも、日程が変わったことが通知されます。"
    },
    {
      value: CHOICE_RELEASE,
      title: "この日程のテロップ操作をやめる",
      description: "日程の確定を外します。ディスプレイはそのままです。GL リストなど、イベントのツールは続けて使えます。"
    }
  ];
}


/**
 * 在席（誰がどの日程を開いているか）を、日程ごとにまとめます。並びは最初に出てきた順。
 * @param {Array<{uid?:string, entryId?:string, displayName?:string, scheduleId?:string, scheduleLabel?:string, scheduleRange?:string, isSelf?:boolean}>} entries
 */
export function groupPresence(entries) {
  const groups = new Map();
  (Array.isArray(entries) ? entries : []).forEach((entry, index) => {
    const key = ensureString(entry?.scheduleId);
    if (!groups.has(key)) {
      const label = ensureString(entry?.scheduleLabel) || "未選択";
      const range = ensureString(entry?.scheduleRange);
      groups.set(key, { key: key || "(none)", label: range ? `${label}（${range}）` : label, members: [] });
    }
    groups.get(key).members.push({
      key: ensureString(entry?.entryId) || ensureString(entry?.uid) || `member-${index}`,
      name: ensureString(entry?.displayName) || ensureString(entry?.uid) || "—",
      isSelf: Boolean(entry?.isSelf)
    });
  });
  return [...groups.values()];
}
