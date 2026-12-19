// operator-presence.js: テロップ操作で、このイベントの在席（operatorPresence/{eventId}）を読みます。
// 自分の在席を書くのは events の画面（src/composables/useHostPresence.js）だけ。
// 読んだ在席は、バナーの「オペレーターの選択状況」（telop-view.js）と、ディスプレイの自動の固定（display-lock.js）に使う。
import { operatorState } from "./operator-state.js";
import { activeChannel } from "./telop-view.js";
import { evaluateScheduleConflict } from "./display-lock.js";
import { operatorPresenceStore } from "../../scripts/shared/firebase/client.js";

const run = { eventId: "", stop: null };

/** 扱っているイベントが変わっていれば、在席の購読を付け替えます */
export function followOperatorPresence() {
  const nextEventId = String(activeChannel.value.eventId || "").trim();
  if (run.eventId === nextEventId) return;
  stopOperatorPresence();
  run.eventId = nextEventId;
  operatorState.operatorPresenceEventId = nextEventId;
  if (!nextEventId) {
    evaluateScheduleConflict();
    return;
  }
  // イベント管理画面と同じ購読を使う（operator-presence-store.js）
  run.stop = operatorPresenceStore.watch(
    nextEventId,
    (raw) => {
      operatorState.operatorPresenceEventId = nextEventId;
      operatorState.operatorPresenceByUser = new Map(Object.entries(raw || {}).map(([entryId, payload]) => [String(entryId), payload || {}]));
      evaluateScheduleConflict();
    },
    () => {}
  );
}

/** 在席の購読をやめ、読んだ在席を空にします */
export function stopOperatorPresence() {
  run.stop?.();
  run.stop = null;
  run.eventId = "";
  operatorState.operatorPresenceEventId = "";
  operatorState.operatorPresenceByUser = new Map();
}
