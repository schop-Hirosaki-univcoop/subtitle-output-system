// useHostPresence.js: 選んでいるイベントの在席を購読し、自分の在席を書き続けます（EventsApp.vue が1回だけ使う）。
// 書く中身（desiredHostPresence）が変わったら書き直し、無くなったら消す。1分ごとに時刻を新しくする。
// 自分の在席がデータベースから消えていたら（ほかのタブが古いものとして消したなど）、書き直す。
import { watch, onScopeDispose } from "vue";
import { authState } from "../events/auth-state.js";
import { selectionState } from "../events/selection-state.js";
import { presenceState, desiredHostPresence } from "../events/presence-state.js";
import { collectOwnHostSessions, chooseHostSessionId } from "../lib/presence-entries.js";
import {
  watchOperatorPresence,
  fetchOperatorPresence,
  createSessionId,
  loadStoredSessionId,
  storeSessionId,
  writeHostPresence,
  touchHostPresence,
  clearHostPresence,
  removeStaleHostSessions
} from "../services/host-presence.js";

const HEARTBEAT_MS = 60_000;

export function useHostPresence() {
  // 在席の購読（選んでいるイベントごとに1つ）
  let stopWatching = () => {};
  watch(
    () => selectionState.selectedEventId,
    (eventId) => {
      stopWatching();
      stopWatching = () => {};
      presenceState.eventId = eventId;
      presenceState.raw = null;
      if (eventId) {
        stopWatching = watchOperatorPresence(eventId, (raw) => {
          if (presenceState.eventId === eventId) presenceState.raw = raw;
        });
      }
    },
    { immediate: true }
  );

  // 自分の在席を書く
  let lastSignature = "";
  let writing = Promise.resolve();
  const write = async (presence) => {
    if (!presence) {
      lastSignature = "";
      presenceState.sessionId = "";
      clearHostPresence();
      return;
    }
    const { uid, eventId } = presence;
    const raw = presenceState.eventId === eventId && presenceState.raw ? presenceState.raw : await fetchOperatorPresence(eventId);
    const ownSessions = collectOwnHostSessions(raw, uid);
    const previous = lastSignature.startsWith(`${eventId}|`) ? presenceState.sessionId : "";
    const sessionId = chooseHostSessionId({
      previous,
      stored: loadStoredSessionId(uid, eventId),
      ownSessions,
      create: createSessionId
    });
    const signature = `${eventId}|${sessionId}|${JSON.stringify(presence)}`;
    presenceState.sessionId = sessionId;
    storeSessionId(uid, eventId, sessionId);
    const stillThere = Boolean(raw?.[sessionId]);
    if (signature === lastSignature && stillThere) return;
    lastSignature = signature;
    writeHostPresence(eventId, sessionId, presence);
    removeStaleHostSessions(
      eventId,
      ownSessions.map((entry) => entry.sessionId).filter((id) => id !== sessionId)
    );
  };
  const queueWrite = () => {
    // 書き込みは順番に（前の書き込みの sessionId を使い直すため）
    writing = writing.then(() => write(desiredHostPresence.value)).catch((error) => console.error("在席を書けませんでした", error));
  };
  watch(desiredHostPresence, queueWrite, { immediate: true });
  // 自分の在席が消えていたら書き直す
  watch(
    () => presenceState.raw,
    (raw) => {
      if (desiredHostPresence.value && presenceState.sessionId && raw && !raw[presenceState.sessionId]) {
        queueWrite();
      }
    }
  );

  const heartbeat = setInterval(() => {
    if (desiredHostPresence.value) touchHostPresence();
  }, HEARTBEAT_MS);

  onScopeDispose(() => {
    clearInterval(heartbeat);
    stopWatching();
    if (authState.user) clearHostPresence();
  });
}
