// event-dialog-state.js: イベントの追加・編集のダイアログ（EventDialog.vue）の状態です。保存は src/events/flow.js の submitEventDialog。
import { reactive } from "vue";

export const eventDialogState = reactive({
  /** "create"（追加）か "edit"（編集） */
  mode: "create",
  eventId: "",
  name: "",
  error: "",
  saving: false
});

/**
 * ダイアログを開く前に、中身を入れ直します。
 * @param {{ mode?: "create" | "edit", event?: { id: string, name?: string } | null }} options
 */
export function prepareEventDialog({ mode = "create", event = null } = {}) {
  const editing = mode === "edit" && Boolean(event);
  Object.assign(eventDialogState, {
    mode: editing ? "edit" : "create",
    eventId: editing ? String(event.id || "") : "",
    name: editing ? String(event.name || "") : "",
    error: "",
    saving: false
  });
}
