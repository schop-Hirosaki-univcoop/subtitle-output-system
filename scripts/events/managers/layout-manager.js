// layout-manager.js: events の画面のレイアウトを受け持ちます。
// - モバイル（幅 960px 以下）：サイドバーとチャットを、ボタンで開く重ねたパネルにする（N・背景で閉じる）
// - デスクトップ：チャットの高さを、画面の残りの高さに合わせる（--events-chat-height）
// 画面の大きさが変わったら、どちらも合わせ直す。

const MOBILE_QUERY = "(max-width: 960px)";

/** CSS の値をピクセルの数にします（読めなければ 0） */
function parseCssPixels(value) {
  if (typeof value !== "string") return 0;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 要素の style に変数を書きます。今と同じ値なら書かない（書くと、その下の要素のスタイルを計算し直すため）。
 * @param {HTMLElement} element
 * @param {string} name
 * @param {string} value 空なら消す
 */
function setInlineVar(element, name, value) {
  if (element.style.getPropertyValue(name) === value) return;
  if (value) {
    element.style.setProperty(name, value);
  } else {
    element.style.removeProperty(name);
  }
}

export class EventLayoutManager {
  /** @param {import('../app.js').EventAdminApp} app */
  constructor(app) {
    this.app = app;
    /** 開いているモバイルのパネル（"sidebar"・"chat"・""） */
    this.activeMobilePanel = "";
    /** パネルを開く前にフォーカスのあった要素（閉じたら戻す） */
    this.lastFocus = null;
    this.resizeObserver = null;
    this.visualViewportResize = null;
    this.chatHeight = 0;
    this.resizeRaf = 0;
    this.scrollRaf = 0;
    this.metricsRaf = 0;
    this.handleResize = this.handleResize.bind(this);
    this.handlePanelKeydown = this.handlePanelKeydown.bind(this);
  }

  /** モバイルのパネルを開閉するボタン・閉じるボタン・背景を結びます */
  bind() {
    (this.app.dom.mobileToggleButtons || []).forEach((button) => {
      if (!button) {
        return;
      }
      button.addEventListener("click", () => {
        const target = button.dataset.mobileTarget || "";
        this.togglePanel(target);
      });
    });

    (this.app.dom.mobileCloseButtons || []).forEach((button) => {
      if (!button) {
        return;
      }
      button.addEventListener("click", () => {
        this.closePanel();
      });
    });

    if (this.app.dom.mobileOverlay) {
      this.app.dom.mobileOverlay.addEventListener("click", (event) => {
        const target = event.target;
        if (!(target instanceof Element)) {
          return;
        }
        if (target === this.app.dom.mobileOverlay || target.closest("[data-mobile-overlay-dismiss]")) {
          this.closePanel();
        }
      });
    }
  }

  observe() {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    this.updateChatHeight();
    if (typeof ResizeObserver === "function") {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
      }
      // 見張るのは、チャットの高さの計算に使う枠だけ。body は一覧などの中身が変わるたびに大きさが変わるので見張らない
      const observer = new ResizeObserver(() => this.scheduleChatHeight());
      const header = document.querySelector(".op-header");
      const layout = this.app.dom.chatContainer?.closest(".events-layout");
      const telopPanel = typeof document !== "undefined" ? document.getElementById("side-telop-panel") : null;
      const targets = [
        header,
        this.app.dom.main,
        this.app.dom.flowStage,
        layout,
        this.app.dom.chatContainer,
        this.app.dom.chatPanel,
        telopPanel
      ];
      const uniqueTargets = Array.from(new Set(targets.filter(Boolean)));
      uniqueTargets.forEach((target) => observer.observe(target));
      this.resizeObserver = observer;
    }
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("orientationchange", this.handleResize);
    window.addEventListener("resize", this.handleResize, { passive: true });
    window.addEventListener("orientationchange", this.handleResize);
    if (window.visualViewport) {
      if (this.visualViewportResize) {
        window.visualViewport.removeEventListener("resize", this.visualViewportResize);
        window.visualViewport.removeEventListener("scroll", this.visualViewportResize);
      }
      this.visualViewportResize = () => this.scheduleChatHeight();
      window.visualViewport.addEventListener("resize", this.visualViewportResize);
      window.visualViewport.addEventListener("scroll", this.visualViewportResize);
    }
  }

  unobserve() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.handleResize);
      window.removeEventListener("orientationchange", this.handleResize);
      if (this.resizeRaf) {
        window.cancelAnimationFrame(this.resizeRaf);
        this.resizeRaf = 0;
      }
      if (this.scrollRaf) {
        window.cancelAnimationFrame(this.scrollRaf);
        this.scrollRaf = 0;
      }
      if (this.metricsRaf) {
        window.cancelAnimationFrame(this.metricsRaf);
        this.metricsRaf = 0;
      }
      if (window.visualViewport && this.visualViewportResize) {
        window.visualViewport.removeEventListener("resize", this.visualViewportResize);
        window.visualViewport.removeEventListener("scroll", this.visualViewportResize);
        this.visualViewportResize = null;
      }
    }
    const layout = this.app.dom.chatContainer?.closest(".events-layout");
    if (this.app.dom.chatContainer) {
      this.app.dom.chatContainer.style.removeProperty("--events-chat-top");
      this.app.dom.chatContainer.style.removeProperty("--events-chat-height");
    }
    if (layout) {
      layout.style.removeProperty("--events-main-panel-height");
    }
  }

  handleResize() {
    if (typeof window === "undefined") {
      return;
    }
    if (this.resizeRaf) {
      return;
    }
    this.resizeRaf = window.requestAnimationFrame(() => {
      this.resizeRaf = 0;
      this.updateChatHeight();
      if (!this.isMobile() && this.activeMobilePanel) {
        this.closePanel({ restoreFocus: false });
      }
      this.syncPanelAccessibility();
      this.app.uiRenderer.refreshChatIndicators();
    });
  }

  isMobile() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(MOBILE_QUERY).matches;
  }

  getPanel(target) {
    if (!target) {
      return null;
    }
    if (target === "sidebar") {
      return this.app.dom.sidebarContainer || (typeof document !== "undefined" ? document.getElementById("events-sidebar") : null);
    }
    if (target === "chat") {
      return this.app.dom.chatContainer || (typeof document !== "undefined" ? document.getElementById("events-chat") : null);
    }
    return null;
  }

  syncPanelAccessibility() {
    const isMobile = this.isMobile();
    ["sidebar", "chat"].forEach((target) => {
      const panel = this.getPanel(target);
      if (!(panel instanceof HTMLElement)) {
        return;
      }
      if (isMobile) {
        const isOpen = panel.classList.contains("is-mobile-open");
        panel.setAttribute("aria-hidden", isOpen ? "false" : "true");
      } else {
        panel.removeAttribute("aria-hidden");
      }
    });
  }

  togglePanel(target) {
    if (!target) {
      return;
    }
    if (!this.isMobile()) {
      const panel = this.getPanel(target);
      if (panel && typeof panel.scrollIntoView === "function") {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      if (panel instanceof HTMLElement) {
        panel.removeAttribute("aria-hidden");
      }
      return;
    }
    if (this.activeMobilePanel === target) {
      this.closePanel();
    } else {
      this.openPanel(target);
    }
  }

  openPanel(target) {
    if (!this.isMobile()) {
      return;
    }
    const panel = this.getPanel(target);
    if (!panel) {
      return;
    }
    if (this.activeMobilePanel && this.activeMobilePanel !== target) {
      this.closePanel({ restoreFocus: false });
    }
    this.activeMobilePanel = target;
    if (panel instanceof HTMLElement) {
      panel.classList.add("is-mobile-open");
      panel.setAttribute("data-mobile-open", "true");
      panel.setAttribute("aria-hidden", "false");
    }
    const body = typeof document !== "undefined" ? document.body : null;
    if (body) {
      body.classList.add("events-mobile-locked");
    }
    if (this.app.dom.mobileOverlay) {
      this.app.dom.mobileOverlay.removeAttribute("hidden");
    }
    (this.app.dom.mobileToggleButtons || []).forEach((button) => {
      if (!button) {
        return;
      }
      const matches = (button.dataset.mobileTarget || "") === target;
      button.setAttribute("aria-expanded", matches ? "true" : "false");
    });
    this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeButton = panel.querySelector("[data-mobile-close]");
    requestAnimationFrame(() => {
      if (closeButton instanceof HTMLElement) {
        closeButton.focus();
      } else if (panel instanceof HTMLElement && typeof panel.focus === "function") {
        panel.focus();
      }
    });
    if (typeof document !== "undefined") {
      document.addEventListener("keydown", this.handlePanelKeydown, true);
    }
    if (target === "chat") {
      this.app.chatReads.acknowledge();
    } else {
      this.app.uiRenderer.refreshChatIndicators();
    }
    this.syncPanelAccessibility();
  }

  closePanel({ restoreFocus = true } = {}) {
    if (!this.activeMobilePanel) {
      (this.app.dom.mobileToggleButtons || []).forEach((button) => {
        if (button) {
          button.setAttribute("aria-expanded", "false");
        }
      });
      this.syncPanelAccessibility();
      this.app.uiRenderer.refreshChatIndicators();
      return;
    }
    const target = this.activeMobilePanel;
    const panel = this.getPanel(target);
    if (panel instanceof HTMLElement) {
      panel.classList.remove("is-mobile-open");
      panel.removeAttribute("data-mobile-open");
      if (this.isMobile()) {
        panel.setAttribute("aria-hidden", "true");
      } else {
        panel.removeAttribute("aria-hidden");
      }
    }
    if (this.app.dom.mobileOverlay && !this.app.dom.mobileOverlay.hasAttribute("hidden")) {
      this.app.dom.mobileOverlay.setAttribute("hidden", "");
    }
    const body = typeof document !== "undefined" ? document.body : null;
    if (body) {
      body.classList.remove("events-mobile-locked");
    }
    (this.app.dom.mobileToggleButtons || []).forEach((button) => {
      if (button) {
        button.setAttribute("aria-expanded", "false");
      }
    });
    if (typeof document !== "undefined") {
      document.removeEventListener("keydown", this.handlePanelKeydown, true);
    }
    const focusTarget = restoreFocus ? this.lastFocus : null;
    this.activeMobilePanel = "";
    this.lastFocus = null;
    this.syncPanelAccessibility();
    this.app.uiRenderer.refreshChatIndicators();
    if (focusTarget && typeof focusTarget.focus === "function") {
      focusTarget.focus();
    }
  }

  handlePanelKeydown(event) {
    // N でモバイルパネルを閉じる（ESCはフルスクリーン解除で使用されるため、Chromeのショートカットと競合しないようにNを使用）
    if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && this.activeMobilePanel) {
      event.preventDefault();
      this.closePanel();
    }
  }

  scrollChatAfterLayout() {
    if (typeof window === "undefined") {
      return;
    }
    if (!this.app.chat || !this.app.chat.autoScroll) {
      return;
    }
    if (this.scrollRaf) {
      window.cancelAnimationFrame(this.scrollRaf);
    }
    this.scrollRaf = window.requestAnimationFrame(() => {
      this.scrollRaf = 0;
      this.app.chat.scrollToLatest(false);
    });
  }

  /**
   * チャットの高さの計算を、次の描画の前に1回だけ行います（大きさの変化が続けて届いても1回にまとめる）。
   * 計算は大きさを読む（レイアウトを確定させる）ので、変化のたびにその場で行わない。
   */
  scheduleChatHeight() {
    if (typeof window === "undefined" || this.metricsRaf) {
      return;
    }
    this.metricsRaf = window.requestAnimationFrame(() => {
      this.metricsRaf = 0;
      this.updateChatHeight();
    });
  }

  updateChatHeight() {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    const chatPanel = this.app.dom.chatPanel;
    const chatContainer = this.app.dom.chatContainer || chatPanel?.closest(".events-chat");
    if (!chatPanel || !chatContainer) {
      return;
    }
    let nextHeight = 0;
    if (this.isMobile()) {
      setInlineVar(chatContainer, "--events-chat-top", "");
      setInlineVar(chatContainer, "--events-chat-height", "");
    } else {
      const docEl = document.documentElement;
      const header = document.querySelector(".op-header");
      const layout = chatContainer.closest(".events-layout");
      const flowStage = this.app.dom.flowStage || document.querySelector(".flow-stage");
      const mainPanel =
        layout?.querySelector(".flow-stage-panel.is-active") ||
        layout?.querySelector(".flow-stage-panel");
      const bodyStyles = window.getComputedStyle(document.body);
      const docStyles = window.getComputedStyle(docEl);
      const mainStyles = this.app.dom.main ? window.getComputedStyle(this.app.dom.main) : null;
      const layoutStyles = layout ? window.getComputedStyle(layout) : null;

      const safeAreaTop = parseCssPixels(docStyles.getPropertyValue("--safe-area-top"));
      const safeAreaBottom = parseCssPixels(docStyles.getPropertyValue("--safe-area-bottom"));
      const bodyPaddingTop = parseCssPixels(bodyStyles.paddingTop);
      const bodyPaddingBottom = parseCssPixels(bodyStyles.paddingBottom);
      const bodyGap = parseCssPixels(bodyStyles.gap);
      const mainGap = mainStyles ? parseCssPixels(mainStyles.gap) : 0;
      const layoutPaddingTop = layoutStyles ? parseCssPixels(layoutStyles.paddingTop) : 0;
      const layoutPaddingBottom = layoutStyles ? parseCssPixels(layoutStyles.paddingBottom) : 0;

      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      const flowStageHeight = flowStage ? flowStage.getBoundingClientRect().height : 0;
      const mainPanelHeight = mainPanel ? mainPanel.getBoundingClientRect().height : 0;

      if (layout) {
        setInlineVar(layout, "--events-main-panel-height", mainPanelHeight > 0 ? `${mainPanelHeight}px` : "");
      }

      const chatStyles = window.getComputedStyle(chatContainer);
      const cssStickyTop = parseCssPixels(chatStyles.top);
      const fallbackStickyTop = bodyPaddingTop + safeAreaTop + headerHeight + bodyGap;
      const stickyTop = cssStickyTop > 0 ? cssStickyTop : fallbackStickyTop;
      const chatOffset = stickyTop + flowStageHeight + mainGap + layoutPaddingTop;
      const viewportHeight = window.innerHeight || docEl.clientHeight;
      const availableHeight = viewportHeight - chatOffset - layoutPaddingBottom - bodyPaddingBottom - safeAreaBottom;

      const heightValue = Math.max(0, Math.round(availableHeight));
      nextHeight = heightValue;
      setInlineVar(chatContainer, "--events-chat-height", heightValue > 0 ? `${heightValue}px` : "");
    }

    const heightChanged = this.chatHeight !== nextHeight;
    this.chatHeight = nextHeight;
    if (heightChanged) {
      this.scrollChatAfterLayout();
    }
  }
}
