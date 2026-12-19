// schedule-context.js: オペレーター画面が、いまどのイベント・日程を扱うかを決めます（Firebase も DOM も使わない）。
// 決め方（上から順に、足りないものを埋める）：
//   1. ページの文脈（events の画面から渡された pageContext）
//   2. ディスプレイの日程の割り当て（文脈に足りないものがあるときだけ）
//   3. 日程の情報（scheduleMetadata）とイベントの一覧から、名前・時刻
// 反映（state・pageContext・在席・購読・ディスプレイの固定）は questions.js の updateScheduleContext。
import { buildScheduleKey } from "../../scripts/shared/channel-paths.js";
import { ensureString } from "../../scripts/shared/text.js";


/**
 * @typedef {object} ScheduleContext
 * @property {string} eventId
 * @property {string} scheduleId
 * @property {string} scheduleKey
 * @property {string} eventName
 * @property {string} scheduleLabel
 * @property {string} startAt
 * @property {string} endAt
 * @property {boolean} selectionConfirmed 日程の選択が確定しているか
 * @property {boolean} applySelection 求めた選択を使うか（false なら選択を空にする）
 * @property {boolean} assignmentDerivedSelection 文脈に何も無く、ディスプレイの割り当てだけから決めたか
 */

/**
 * @param {object} input
 * @param {object} input.context いまの pageContext
 * @param {boolean} [input.selectionConfirmedOption] 呼ぶ側が確定かを決めるとき
 * @param {string} input.currentSchedule state.currentSchedule
 * @param {string} input.activeEventId state.activeEventId（空なら割り当てを見ない。古い割り当てで選ばないように）
 * @param {() => object | null} input.getAssignment ディスプレイの日程の割り当て（要るときだけ呼ぶ）
 * @param {(scheduleKey: string, fallbackLabel: string, fallbackScheduleId: string) => string} [input.resolveLabel]
 * @param {Map<string, object> | null} input.metadataMap
 * @param {Map<string, object> | null} input.eventsMap
 * @returns {ScheduleContext}
 */
export function resolveScheduleContext({
  context = {},
  selectionConfirmedOption,
  currentSchedule = "",
  activeEventId = "",
  getAssignment = () => null,
  resolveLabel,
  metadataMap = null,
  eventsMap = null
}) {
  const contextConfirmed =
    typeof selectionConfirmedOption === "boolean" ? selectionConfirmedOption : context.selectionConfirmed === true;
  // 確定していなくても、文脈にイベント・日程があれば使う
  // （lockDisplayToSchedule で pageContext を変えたあとに、別の処理から呼ばれることがある）
  const contextEventId = ensureString(context.eventId);
  const contextScheduleId = ensureString(context.scheduleId);
  const contextScheduleKey = ensureString(context.scheduleKey);
  const contextHasSelection = Boolean(contextEventId || contextScheduleId || contextScheduleKey);

  let eventId = contextEventId;
  let scheduleId = contextScheduleId;
  let scheduleKey = (contextConfirmed ? ensureString(currentSchedule) : "") || contextScheduleKey;
  // 割り当てを見る前から、選択が決まっていたか（確定していて currentSchedule がある場合も含む）
  const selectedBeforeAssignment = contextHasSelection || Boolean(scheduleKey);
  if (!scheduleKey && eventId && scheduleId) scheduleKey = buildScheduleKey(eventId, scheduleId);

  // 2. 足りなければ、ディスプレイの割り当てで埋める
  let assignmentLabel = "";
  let assignmentDerivedSelection = false;
  if (!eventId || !scheduleId || !scheduleKey) {
    const assignment = ensureString(activeEventId) ? getAssignment() : null;
    const assignmentEvent = ensureString(assignment?.eventId);
    const assignmentSchedule = ensureString(assignment?.scheduleId);
    if (!eventId) eventId = assignmentEvent;
    if (!scheduleId) scheduleId = assignmentSchedule;
    if (!scheduleKey && assignmentEvent && assignmentSchedule) scheduleKey = buildScheduleKey(assignmentEvent, assignmentSchedule);
    // 日程の名前は日程の情報から（古いデータのため、割り当てに入っている名前も使う）
    const storedLabel = ensureString(assignment?.scheduleLabel);
    assignmentLabel =
      (scheduleKey && typeof resolveLabel === "function" ? resolveLabel(scheduleKey, storedLabel, assignmentSchedule) : "") ||
      storedLabel ||
      assignmentSchedule;
    assignmentDerivedSelection = Boolean(assignmentEvent && assignmentSchedule) && !selectedBeforeAssignment;
  }

  // 3. 日程の情報で、イベント・日程・名前・時刻を決める
  const meta =
    (scheduleKey && metadataMap?.get(scheduleKey)) ||
    (eventId && scheduleId && metadataMap?.get(buildScheduleKey(eventId, scheduleId))) ||
    null;
  if (meta) {
    eventId = ensureString(meta.eventId) || eventId;
    scheduleId = ensureString(meta.scheduleId) || scheduleId;
  }
  if (scheduleKey && (!eventId || !scheduleId)) {
    const [eventPart, schedulePart] = scheduleKey.split("::");
    if (!eventId && eventPart) eventId = ensureString(eventPart);
    if (!scheduleId && schedulePart) scheduleId = ensureString(schedulePart);
  }

  let eventName = contextConfirmed ? ensureString(context.eventName) : "";
  if (meta?.eventName) {
    eventName = ensureString(meta.eventName);
  } else if (!eventName && eventId) {
    eventName = ensureString(eventsMap?.get(eventId)?.name);
  }
  let scheduleLabel = (contextConfirmed ? ensureString(context.scheduleLabel) : "") || assignmentLabel;
  if (meta?.label) scheduleLabel = ensureString(meta.label);
  let startAt = ensureString(meta?.startAt || (contextConfirmed ? context.startAt || context.scheduleStart : "") || "");
  let endAt = ensureString(meta?.endAt || (contextConfirmed ? context.endAt || context.scheduleEnd : "") || "");

  // 確定した文脈が割り当てだけから決まったのに日程が無いときは、選択を空にする
  const applySelection = Boolean(scheduleKey) || !(assignmentDerivedSelection && contextConfirmed);
  if (!applySelection) {
    scheduleKey = eventId = scheduleId = eventName = scheduleLabel = startAt = endAt = "";
  }

  const selectionConfirmed =
    applySelection && eventId && scheduleId
      ? typeof selectionConfirmedOption === "boolean"
        ? selectionConfirmedOption
        : contextConfirmed || (!assignmentDerivedSelection && Boolean(contextEventId || contextScheduleId))
      : false;

  return {
    eventId,
    scheduleId,
    scheduleKey,
    eventName,
    scheduleLabel,
    startAt,
    endAt,
    selectionConfirmed: Boolean(selectionConfirmed),
    applySelection,
    assignmentDerivedSelection
  };
}

/** 求めた文脈が、いまの pageContext と違うか */
export function scheduleContextChanged(context = {}, next) {
  return (
    ensureString(context.eventId) !== next.eventId ||
    ensureString(context.scheduleId) !== next.scheduleId ||
    ensureString(context.scheduleKey) !== next.scheduleKey ||
    ensureString(context.eventName) !== next.eventName ||
    ensureString(context.scheduleLabel) !== next.scheduleLabel ||
    ensureString(context.startAt) !== next.startAt ||
    ensureString(context.endAt) !== next.endAt ||
    (context.selectionConfirmed === true) !== next.selectionConfirmed
  );
}
