// shell-actions.js: 外枠の Vue の部品から EventAdminApp を動かすための窓口です（provide / inject で渡す）。
import { inject } from "vue";

export const EVENTS_SHELL_KEY = Symbol("eventsShell");

/**
 * @returns {{
 *   showPanel: (panelId: string) => void,
 *   copyDisplayUrl: () => void,
 *   gotoTelopSchedule: () => void,
 *   backup: () => void,
 *   restore: () => void,
 *   toggleFullscreen: () => void,
 *   openKeyboardHelp: () => void,
 *   registerKeyboardHelp: (element: HTMLElement) => void
 * }}
 */
export function useShellActions() {
  const actions = inject(EVENTS_SHELL_KEY, null);
  if (!actions) {
    throw new Error("events の外枠の操作が渡されていません（src/events/mount.js の mountEventsUi を使ってください）");
  }
  return actions;
}
