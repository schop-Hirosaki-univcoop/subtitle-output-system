// useEventsAuth.js: events の画面のログインの状態と、ログアウトの操作です（ヘッダーとキー操作の L から使う）。
import { computed } from "vue";
import { authState, formatUserLabel } from "../events/auth-state.js";
import { signOutFromEvents } from "../services/events-auth.js";
import { showFlowAlert } from "../events/flow-alert.js";

/** ログアウトします。失敗したら、イベント・日程のパネルの上に知らせる */
export async function logoutFromEvents() {
  try {
    await signOutFromEvents();
  } catch (error) {
    console.error("ログアウトできませんでした", error);
    showFlowAlert("ログアウトに失敗しました。時間をおいて再度お試しください。");
  }
}

export function useEventsAuth() {
  return {
    state: authState,
    userLabel: computed(() => formatUserLabel(authState.user)),
    logout: logoutFromEvents
  };
}
