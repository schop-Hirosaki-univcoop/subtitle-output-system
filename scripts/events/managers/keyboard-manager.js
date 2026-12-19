// keyboard-manager.js: events の画面（operator.html 全体）のキー操作を受け持ちます。
// 一覧は src/events/keyboard-shortcuts.js（? で開く「キーボード操作」）。キーを足したり変えたりしたら、あちらも直す。
//
// 判定は上から順に行い、どれかが処理したら終わる。
//   1. ダイアログ（表示モードの確認の F・N、Esc・N で閉じる）
//   2. フォーカスを戻すキー（チャットの入力欄の Esc、M）
//   3. ダイアログが開いていれば、ここで終わり
//   4. どこでも使えるキー（?・番号キー・Alt+T・L・F・/）
//   5. フォーカスのある場所のキー（右サイドテロップ・チャット・パネルの一覧の上下）
//   6. 開いているパネルのキー（イベント・日程の A・R・E・Delete・Enter など）
import { authState } from "../../../src/events/auth-state.js";
import { logoutFromEvents } from "../../../src/composables/useEventsAuth.js";
import { SHORTCUT_KEY_TO_PANEL } from "../config.js";
import { logError } from "../helpers.js";
import { shellState } from "../../../src/events/shell-state.js";
import { eventsPanelState } from "../../../src/events/events-panel-state.js";
import { schedulesPanelState } from "../../../src/events/schedules-panel-state.js";
import { isEditableElement, isPlainKey, isLetterKey, verticalArrowDirection } from "../../shared/key-utils.js";
import { isFullscreenActive } from "./fullscreen-manager.js";

/** 要素そのものか、その中にフォーカスがあるか */
function contains(element, active) {
  return Boolean(element && active && (element === active || (active instanceof Node && element.contains(active))));
}

/** 修飾キー（Alt・Ctrl・⌘）を押していないか。Shift は問わない */
function noCommandModifier(event) {
  return !event.altKey && !event.ctrlKey && !event.metaKey;
}

export class EventKeyboardManager {
  /** @param {import('../app.js').EventAdminApp} app */
  constructor(app) {
    this.app = app;
    this.handle = this.handle.bind(this);
  }

  /** document の keydown（捕捉の段階）で呼ばれます。 */
  handle(event) {
    if (this.handleDialogKeys(event)) return;
    if (this.handleFocusReturnKeys(event)) return;
    if (this.app.activeDialog || event.defaultPrevented) return;
    const inField = isEditableElement(event.target);
    if (this.handleGlobalKeys(event, inField)) return;
    if (this.handleFocusedAreaKeys(event, inField)) return;
    this.handlePanelKeys(event, inField);
  }

  // --- 1. ダイアログ --------------------------------------------------------

  handleDialogKeys(event) {
    const app = this.app;
    const { dom } = app;
    // 表示モードの確認：F でフルスクリーンで続ける、N で通常表示のまま
    if (app.activeDialog === dom.fullscreenPromptDialog && !isEditableElement(event.target) && isPlainKey(event)) {
      if (isLetterKey(event, "f")) {
        event.preventDefault();
        if (dom.fullscreenPromptEnterButton && !dom.fullscreenPromptEnterButton.disabled) {
          app.fullscreen.choosePromptFullscreen().catch((error) => logError("Failed to handle fullscreen prompt", error));
        }
        return true;
      }
      if (isLetterKey(event, "n")) {
        event.preventDefault();
        if (dom.fullscreenPromptStayButton && !dom.fullscreenPromptStayButton.disabled) {
          app.fullscreen.choosePromptNormal();
        }
        return true;
      }
    }
    // Esc はいつでも有効（フルスクリーンの解除にも使う）。ダイアログが開いていれば、確認だけはキャンセルにする
    if (event.key === "Escape") {
      if (app.activeDialog) {
        event.preventDefault();
        if (app.activeDialog === dom.confirmDialog) app.resolveConfirm(false);
        return true;
      }
      return this.handleChatInputEscape(event);
    }
    // N でダイアログを閉じる（入力欄にいるときは文字の入力）
    if (app.activeDialog && isLetterKey(event, "n") && isPlainKey(event)) {
      if (isEditableElement(document.activeElement)) return true;
      event.preventDefault();
      if (app.activeDialog === dom.confirmDialog) {
        app.resolveConfirm(false);
      } else {
        app.closeDialog(app.activeDialog);
      }
      return true;
    }
    return false;
  }

  // --- 2. フォーカスを戻すキー ------------------------------------------------

  /** チャットの入力欄で Esc → チャットの本体へ（フルスクリーンのときは Esc を解除に使うので何もしない） */
  handleChatInputEscape(event) {
    const { dom } = this.app;
    if (isFullscreenActive() || !contains(dom.chatInput, document.activeElement)) return true;
    event.preventDefault();
    dom.chatScroll?.focus();
    return true;
  }

  /** M でチャットの本体・右サイドテロップからパネルへ戻る */
  handleFocusReturnKeys(event) {
    if (!isLetterKey(event, "m") || !isPlainKey(event)) return false;
    const { dom } = this.app;
    const active = document.activeElement;
    const fromChat = dom.chatScroll && active === dom.chatScroll;
    const fromSideTelop = contains(document.getElementById("side-telop-panel"), active);
    if (!fromChat && !fromSideTelop) return false;
    event.preventDefault();
    dom.flowStagePanels?.focus();
    return true;
  }

  // --- 4. どこでも使えるキー ----------------------------------------------------

  handleGlobalKeys(event, inField) {
    const app = this.app;
    // ? でキーボード操作の一覧
    if (!inField && noCommandModifier(event) && event.key === "?") {
      event.preventDefault();
      app.openKeyboardHelp();
      return true;
    }
    // 番号キーでパネルを開く（config.js の SHORTCUT_KEY_TO_PANEL。ステップ表示とツールの一覧で押せるものだけ）
    if (!inField && noCommandModifier(event)) {
      const panelId = SHORTCUT_KEY_TO_PANEL[parseInt(String(event.key), 10)];
      if (panelId) {
        const targets = [...shellState.steps, ...shellState.eventTools, ...shellState.sharedTools];
        if (targets.find((item) => (item.panel || item.id) === panelId)?.enabled) {
          event.preventDefault();
          app.navigationManager.showPanel(panelId);
          return true;
        }
      }
    }
    // Alt・⌥ + T で右サイドテロップへ（テロップ操作パネルが見えているときだけ。たたんでいれば開く）
    if ((event.altKey || event.metaKey) && !event.ctrlKey && !event.shiftKey && isLetterKey(event, "t")) {
      const sideTelopPanel = document.getElementById("side-telop-panel");
      if (sideTelopPanel && sideTelopPanel.getClientRects().length > 0) {
        event.preventDefault();
        window.operatorEmbed?.openSideTelopPanel();
        sideTelopPanel.focus();
        return true;
      }
    }
    if (inField || !isPlainKey(event)) {
      // / は Shift を問わない（キーボードによって Shift が要る）
      return !inField && noCommandModifier(event) && event.key === "/" && this.focusChatInput(event);
    }
    // L でログアウト
    if (isLetterKey(event, "l")) {
      if (authState.user && !authState.signingOut) {
        event.preventDefault();
        void logoutFromEvents();
        return true;
      }
    }
    // F でフルスクリーンの切り替え
    if (isLetterKey(event, "f") && shellState.header.fullscreenSupported) {
      event.preventDefault();
      app.fullscreen.toggle().catch((error) => logError("Failed to toggle fullscreen", error));
      return true;
    }
    return event.key === "/" && this.focusChatInput(event);
  }

  /** / でチャットの入力欄へ */
  focusChatInput(event) {
    const chatInput = this.app.dom.chatInput;
    if (!chatInput || chatInput.disabled) return false;
    event.preventDefault();
    chatInput.focus();
    return true;
  }

  // --- 5. フォーカスのある場所のキー ------------------------------------------

  handleFocusedAreaKeys(event, inField) {
    if (inField || !noCommandModifier(event)) return false;
    const { dom } = this.app;
    const active = document.activeElement;
    const sideTelopPanel = document.getElementById("side-telop-panel");
    if (contains(sideTelopPanel, active)) {
      return !sideTelopPanel.hidden && this.handleSideTelopKeys(event);
    }
    const direction = verticalArrowDirection(event);
    if (!direction) return false;
    // チャットの本体：上下でスクロール
    if (dom.chatScroll && active === dom.chatScroll) {
      event.preventDefault();
      dom.chatScroll.scrollBy({ top: direction * 100, behavior: "smooth" });
      return true;
    }
    // パネル：上下で一覧の選択を動かす
    if (contains(dom.flowStagePanels, active)) {
      return this.moveListSelection(event, direction);
    }
    return false;
  }

  /** 右サイドテロップ：上下で選ぶ（端からは反対の端へ）、A で追加、E で編集、Delete で削除 */
  handleSideTelopKeys(event) {
    const direction = verticalArrowDirection(event);
    if (direction) {
      event.preventDefault();
      const items = Array.from(document.querySelectorAll("#side-telop-list .side-telop-item"));
      if (!items.length) return true;
      const current = items.findIndex((item) => item.classList.contains("is-selected"));
      const next = current < 0 ? (direction > 0 ? 0 : items.length - 1) : (current + direction + items.length) % items.length;
      items[next].click();
      items[next].focus();
      return true;
    }
    const buttonId = event.key === "Delete" ? "side-telop-delete" : isLetterKey(event, "a") ? "side-telop-add" : isLetterKey(event, "e") ? "side-telop-edit" : "";
    const button = buttonId ? document.getElementById(buttonId) : null;
    if (!button || button.disabled) return false;
    event.preventDefault();
    button.click();
    return true;
  }

  moveListSelection(event, direction) {
    const app = this.app;
    if (app.activePanel === "schedules" && schedulesPanelState.items.length > 0) {
      event.preventDefault();
      app.moveScheduleSelection(direction);
      return true;
    }
    if (app.activePanel === "events" && app.events.length > 0) {
      event.preventDefault();
      app.moveEventSelection(direction);
      return true;
    }
    return false;
  }

  // --- 6. 開いているパネルのキー ------------------------------------------------

  handlePanelKeys(event, inField) {
    // 入力欄にいるときは、Ctrl・⌘ つきのキーだけ
    if (inField && !(event.ctrlKey || event.metaKey)) return;
    if (this.app.activePanel === "events") {
      this.handleEventsPanelKeys(event);
    } else if (this.app.activePanel === "schedules") {
      this.handleSchedulesPanelKeys(event);
    }
  }

  handleEventsPanelKeys(event) {
    const app = this.app;
    const plain = noCommandModifier(event);
    if (isLetterKey(event, "a") && plain) {
      event.preventDefault();
      if (eventsPanelState.canAdd) app.openEventDialog({ mode: "create" });
      return;
    }
    if (isLetterKey(event, "p") && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      if (eventsPanelState.canPrint) app.print.printEvents();
      return;
    }
    if (isLetterKey(event, "r") && plain) {
      if (!eventsPanelState.canRefresh || eventsPanelState.refreshing) return;
      event.preventDefault();
      void app.refreshEvents();
      return;
    }
    const selected = app.getSelectedEvent();
    if (!selected || !plain) return;
    if (isLetterKey(event, "e")) {
      event.preventDefault();
      app.openEventDialog({ mode: "edit", event: selected });
    } else if (event.key === "Delete") {
      event.preventDefault();
      app.deleteSelectedEvent();
    }
  }

  handleSchedulesPanelKeys(event) {
    const app = this.app;
    const plain = noCommandModifier(event);
    if (!plain) return;
    if (isLetterKey(event, "a")) {
      event.preventDefault();
      if (schedulesPanelState.canAdd) app.openScheduleDialog({ mode: "create" });
      return;
    }
    if (isLetterKey(event, "r")) {
      if (!schedulesPanelState.canRefresh || schedulesPanelState.refreshing) return;
      event.preventDefault();
      void app.refreshSchedules();
      return;
    }
    const selected = app.getSelectedSchedule();
    if (!selected) return;
    if (isLetterKey(event, "e")) {
      event.preventDefault();
      app.openScheduleDialog({ mode: "edit", schedule: selected });
    } else if (event.key === "Delete") {
      event.preventDefault();
      app.deleteSelectedSchedule();
    } else if (event.key === "Enter" && !event.shiftKey) {
      // 2件以上を選んでいるときは、どれで進むのか分からないので進まない
      if (!app.selectedScheduleId || app.scheduleBatchSet.size > 0) return;
      event.preventDefault();
      // 「確定」のボタンと同じ動きにする
      void app.handleFlowNavigation("operator", { sourceButton: null, originPanel: "schedules" });
    }
  }
}
