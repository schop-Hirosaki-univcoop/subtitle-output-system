// question-streams.js: テロップ操作が読む質問の購読です。届いたものは operatorState の questionSources に入れる
// （一覧などは operator-state.js が computed で求める）。
// - 選んでいるイベントの質問と Pick Up（src/services/event-question-source.js）
// - そのイベントの質問の状態（questionStatus/{eventId}）
// - 質問フォームのイベントと日程（questionIntake）
import { operatorState, operatorSession, questionSources } from "./operator-state.js";
import { handlePickupLoadError } from "./pickup.js";
import { createEventQuestionSource } from "../services/event-question-source.js";
import { readQuestionIntake, watchQuestionIntake, watchQuestionStatus } from "../services/question-intake.js";
import { database, ref, query, orderByChild, onValue } from "../../scripts/shared/firebase/client.js";
import { equalTo } from "../../scripts/shared/firebase/sdk-database.js";
import { normalizeEventId } from "../../scripts/shared/channel-paths.js";
import { QUESTION_INTAKE_TOKENS_PATH, NORMAL_QUESTIONS_PATH, PICKUP_QUESTIONS_PATH } from "../../scripts/shared/rtdb-paths.js";

// 選んでいるイベントの質問だけを購読する
const questionSource = createEventQuestionSource({
  database,
  ops: { ref, query, orderByChild, equalTo, onValue },
  paths: { tokens: QUESTION_INTAKE_TOKENS_PATH, normal: NORMAL_QUESTIONS_PATH, pickup: PICKUP_QUESTIONS_PATH },
  onChange: ({ normal, pickup, tokens }) => {
    questionSources.questions = { normal, pickup };
    questionSources.tokens = tokens;
  },
  // Pick Up のパネルも、この購読の結果を使う（届いたらすぐ入れる。質問の一覧はまとめて onChange）
  onPickup: (pickup) => {
    questionSources.questions = { ...questionSources.questions, pickup };
    questionSources.pickupLoaded = true;
  },
  onPickupError: (error) => handlePickupLoadError(error)
});

const run = { stopStatus: null, stopIntake: null };

/**
 * 選んでいるイベントの質問を購読します（同じイベントなら何もしない）。
 * ログインの準備が済むまでは購読しない（Pick Up は読む権限が要り、拒まれた購読は付け直されない）
 */
export function followQuestionEvent() {
  if (!operatorSession.isAuthorized) return;
  questionSource.setEvent(operatorState.activeEventId || "");
}

/**
 * 選んでいるイベントの質問の状態を（購読し直して）読みます。
 * 状態は questionStatus/{eventId}/{scheduleId}/{uid} に置かれる。イベント全体を購読し、
 * 質問ごとにどの日程の状態を使うかは一覧を作るとき（operator-state.js の allQuestions）に決める。
 */
export function startQuestionStatusStream() {
  run.stopStatus?.();
  run.stopStatus = null;
  // 前のイベントの状態を残さない
  questionSources.statusEvent = null;
  const eventId = operatorState.activeEventId || "";
  if (!eventId) return;
  run.stopStatus = watchQuestionStatus(eventId, (branch) => {
    if ((operatorState.activeEventId || "") !== eventId) return;
    questionSources.statusEvent = { eventId: normalizeEventId(eventId), branch };
  });
}

/** 質問フォームのイベントと日程を、まとめて読んでから購読します（ログインしたとき） */
export async function startQuestionIntake() {
  const { events, schedules } = await readQuestionIntake();
  questionSources.eventsBranch = events;
  questionSources.schedulesBranch = schedules;
  run.stopIntake?.();
  run.stopIntake = watchQuestionIntake({
    onEvents: (value) => {
      questionSources.eventsBranch = value;
    },
    onSchedules: (value) => {
      questionSources.schedulesBranch = value;
    }
  });
}

/** すべての購読をやめます（ログアウトのとき） */
export function stopQuestionStreams() {
  questionSource.stop();
  run.stopStatus?.();
  run.stopStatus = null;
  run.stopIntake?.();
  run.stopIntake = null;
}
