// shell-actions.js: 外枠（ヘッダー・ステップ表示・サイドバー）の部品に渡す操作の窓口です（EventsApp.vue が provide する）。
import { inject } from "vue";

export const EVENTS_SHELL_KEY = Symbol("eventsShell");

/**
 * @returns {{
 *   showPanel: (panelId: string) => void,
 *   copyDisplayUrl: (targetId?: string) => void,
 *   gotoTelopSchedule: () => void,
 *   backup: () => void,
 *   restore: () => void,
 *   toggleFullscreen: () => void,
 *   openKeyboardHelp: () => void
 * }}
 */
export function useShellActions() {
  const actions = inject(EVENTS_SHELL_KEY, null);
  if (!actions) {
    throw new Error("events の外枠の操作が渡されていません（EventsApp.vue が provide する）");
  }
  return actions;
}
