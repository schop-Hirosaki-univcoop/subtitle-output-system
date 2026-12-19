// question-intake.js: テロップ操作が読む、質問フォームのイベント・日程（questionIntake）と質問の状態（questionStatus）の購読です。
import {
  database,
  ref,
  onValue,
  get,
  questionIntakeEventsRef,
  questionIntakeSchedulesRef
} from "../../scripts/shared/firebase/client.js";
import { questionStatusEventPath } from "../../scripts/shared/rtdb-paths.js";

/** イベントと日程をまとめて読みます（ログインしたとき） */
export async function readQuestionIntake() {
  const [events, schedules] = await Promise.all([get(questionIntakeEventsRef), get(questionIntakeSchedulesRef)]);
  return { events: events.val() || {}, schedules: schedules.val() || {} };
}

/** イベントと日程を購読します。@returns {() => void} やめる */
export function watchQuestionIntake({ onEvents, onSchedules }) {
  const stopEvents = onValue(questionIntakeEventsRef, (snapshot) => onEvents(snapshot.val() || {}));
  const stopSchedules = onValue(questionIntakeSchedulesRef, (snapshot) => onSchedules(snapshot.val() || {}));
  return () => {
    stopEvents();
    stopSchedules();
  };
}

/** そのイベントの質問の状態（questionStatus/{eventId}）を購読します。@returns {() => void} */
export function watchQuestionStatus(eventId, onData) {
  return onValue(ref(database, questionStatusEventPath(eventId)), (snapshot) => onData(snapshot.val() || {}));
}
