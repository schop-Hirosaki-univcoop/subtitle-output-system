// telop-link.js: events の画面で選んでいるものを、テロップ操作（src/operator）に渡します。
// - 選んでいるものから文脈を作る（src/lib/operator-context.js）。テロップ操作（telop.js）は、これを見張って状態に入れる
// - 操作ログのパネルを開いた・閉じたことを渡す（開いたときに読み込む）
import { computed, effectScope, watch } from "vue";
import { buildOperatorContext } from "../lib/operator-context.js";
import { authState } from "./auth-state.js";
import { selectionState, selectedEvent, eventSchedules, activePanel } from "./selection-state.js";
import { isScheduleSelectionCommitted } from "./shell-state.js";
import { presenceState } from "./presence-state.js";
import { setLogsPanelActive } from "../operator/logs.js";

/** テロップ操作に渡す文脈（選んでいるイベント・日程と、確定した日程） */
export const operatorContext = computed(() =>
  buildOperatorContext({
    event: selectedEvent.value,
    schedules: eventSchedules.value,
    selectedScheduleId: selectionState.selectedScheduleId,
    committedScheduleId: selectionState.committedScheduleId,
    committedScheduleLabel: selectionState.committedScheduleLabel,
    scheduleCommitted: isScheduleSelectionCommitted(selectionState.committedScheduleId, selectionState.selectedScheduleId),
    sessionId: presenceState.sessionId,
    ownerUid: authState.user?.uid
  })
);

/** 見張りを始めます（EventsApp.vue が1回だけ呼ぶ）。止める関数を返す */
export function initTelopLink() {
  const scope = effectScope(true);
  scope.run(() => {
    // 操作ログは、開いているときだけ取る（閉じている間の更新は、開いたときに取る）
    watch(activePanel, (panel) => setLogsPanelActive(panel === "logs"), { immediate: true });
  });
  return () => scope.stop();
}
