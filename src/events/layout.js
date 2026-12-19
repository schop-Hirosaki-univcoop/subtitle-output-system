// layout.js: events の画面のレイアウトの動きです。状態は layout-state.js。
// - モバイル：サイドバーとチャットのパネルを開け閉めする（N・背景・閉じるボタンで閉じる。閉じたらフォーカスを戻す）
// - デスクトップ：チャットの高さを、画面の残りの高さに合わせる（--events-chat-height。大きさを読むので、ここだけ DOM を読む）
// 画面の大きさが変わったら、どちらも合わせ直す。
import { nextTick, watch } from "vue";
import { layoutState, MOBILE_QUERY } from "./layout-state.js";
import { activePanel } from "./selection-state.js";
import { acknowledgeChat, isChatFollowingLatest, scrollChatToLatest } from "./chat.js";

const PANEL_IDS = { sidebar: "events-sidebar", chat: "events-chat" };

/** パネルを開く前にフォーカスのあった要素（閉じたら戻す） */
let lastFocus = null;

function handlePanelKeydown(event) {
  // N で閉じる（Esc はフルスクリーンの解除に使うので）
  if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && layoutState.mobilePanel) {
    event.preventDefault();
    closeMobilePanel();
  }
}

/** モバイルのパネルを開く。チャットを開いたら読んだことにする */
export function openMobilePanel(target) {
  if (!layoutState.isMobile || !PANEL_IDS[target]) return;
  if (layoutState.mobilePanel && layoutState.mobilePanel !== target) closeMobilePanel({ restoreFocus: false });
  layoutState.mobilePanel = target;
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  void nextTick(() => {
    const panel = document.getElementById(PANEL_IDS[target]);
    const close = panel?.querySelector("[data-mobile-close]");
    requestAnimationFrame(() => (close instanceof HTMLElement ? close : panel)?.focus());
  });
  document.addEventListener("keydown", handlePanelKeydown, true);
  if (target === "chat") acknowledgeChat();
}

/** 開いているモバイルのパネルを閉じる */
export function closeMobilePanel({ restoreFocus = true } = {}) {
  if (!layoutState.mobilePanel) return;
  layoutState.mobilePanel = "";
  document.removeEventListener("keydown", handlePanelKeydown, true);
  const focusTarget = restoreFocus ? lastFocus : null;
  lastFocus = null;
  if (focusTarget?.isConnected) focusTarget.focus();
}

/** モバイルのボタン：開いていれば閉じ、閉じていれば開く。デスクトップでは、そのパネルまでスクロールする */
export function toggleMobilePanel(target) {
  if (!layoutState.isMobile) {
    document.getElementById(PANEL_IDS[target])?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (layoutState.mobilePanel === target) closeMobilePanel();
  else openMobilePanel(target);
}

// --- チャットの高さ（デスクトップ） ---

/** CSS の値をピクセルの数にします（読めなければ 0） */
function parseCssPixels(value) {
  const parsed = Number.parseFloat(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 要素の style に変数を書きます。今と同じなら書かない（書くと、その下のスタイルを計算し直すため）。空なら消す */
function setInlineVar(element, name, value) {
  if (element.style.getPropertyValue(name) === value) return;
  if (value) element.style.setProperty(name, value);
  else element.style.removeProperty(name);
}

let chatHeight = 0;
let metricsRaf = 0;
let scrollRaf = 0;

/** チャットの高さを合わせ直します（画面の残りの高さ） */
export function updateChatHeight() {
  const chatContainer = document.getElementById("events-chat");
  if (!chatContainer || !document.getElementById("flow-chat-panel")) return;
  let nextHeight = 0;
  if (layoutState.isMobile) {
    setInlineVar(chatContainer, "--events-chat-top", "");
    setInlineVar(chatContainer, "--events-chat-height", "");
  } else {
    const docStyles = getComputedStyle(document.documentElement);
    const bodyStyles = getComputedStyle(document.body);
    const main = document.getElementById("events-main");
    const mainStyles = main ? getComputedStyle(main) : null;
    const layout = chatContainer.closest(".events-layout");
    const layoutStyles = layout ? getComputedStyle(layout) : null;
    const header = document.querySelector(".op-header");
    const flowStage = document.querySelector(".flow-stage");
    const mainPanel = layout?.querySelector(".flow-stage-panel:not([hidden])") || layout?.querySelector(".flow-stage-panel");
    const mainPanelHeight = mainPanel ? mainPanel.getBoundingClientRect().height : 0;
    if (layout) setInlineVar(layout, "--events-main-panel-height", mainPanelHeight > 0 ? `${mainPanelHeight}px` : "");
    const cssStickyTop = parseCssPixels(getComputedStyle(chatContainer).top);
    const stickyTop =
      cssStickyTop > 0
        ? cssStickyTop
        : parseCssPixels(bodyStyles.paddingTop) +
          parseCssPixels(docStyles.getPropertyValue("--safe-area-top")) +
          (header ? header.getBoundingClientRect().height : 0) +
          parseCssPixels(bodyStyles.gap);
    const chatOffset =
      stickyTop +
      (flowStage ? flowStage.getBoundingClientRect().height : 0) +
      (mainStyles ? parseCssPixels(mainStyles.gap) : 0) +
      (layoutStyles ? parseCssPixels(layoutStyles.paddingTop) : 0);
    const available =
      (window.innerHeight || document.documentElement.clientHeight) -
      chatOffset -
      (layoutStyles ? parseCssPixels(layoutStyles.paddingBottom) : 0) -
      parseCssPixels(bodyStyles.paddingBottom) -
      parseCssPixels(docStyles.getPropertyValue("--safe-area-bottom"));
    nextHeight = Math.max(0, Math.round(available));
    setInlineVar(chatContainer, "--events-chat-height", nextHeight > 0 ? `${nextHeight}px` : "");
  }
  const changed = chatHeight !== nextHeight;
  chatHeight = nextHeight;
  // 高さが変わったら、下まで見ていたチャットを下に合わせ直す
  if (changed && isChatFollowingLatest()) {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = requestAnimationFrame(() => scrollChatToLatest(false));
  }
}

/** チャットの高さの計算を、次の描画の前に1回だけ行う（大きさの変化が続けて届いても1回にまとめる） */
function scheduleChatHeight() {
  if (metricsRaf) return;
  metricsRaf = requestAnimationFrame(() => {
    metricsRaf = 0;
    updateChatHeight();
  });
}

/** 見張りを始めます（EventsApp.vue が描いたあとに1回だけ呼ぶ）。止める関数を返す */
export function initLayout() {
  const media = window.matchMedia(MOBILE_QUERY);
  const syncMobile = () => {
    layoutState.isMobile = media.matches;
    if (!media.matches) closeMobilePanel({ restoreFocus: false });
  };
  syncMobile();
  media.addEventListener("change", syncMobile);

  // 見張るのは、チャットの高さの計算に使う枠だけ（body は中身が変わるたびに大きさが変わるので見張らない）
  const observer = new ResizeObserver(scheduleChatHeight);
  [
    document.querySelector(".op-header"),
    document.getElementById("events-main"),
    document.querySelector(".flow-stage"),
    document.querySelector(".events-layout"),
    document.getElementById("events-chat"),
    document.getElementById("flow-chat-panel"),
    document.getElementById("side-telop-panel")
  ]
    .filter(Boolean)
    .forEach((target) => observer.observe(target));
  window.addEventListener("resize", scheduleChatHeight, { passive: true });
  window.addEventListener("orientationchange", scheduleChatHeight);
  window.visualViewport?.addEventListener("resize", scheduleChatHeight);
  window.visualViewport?.addEventListener("scroll", scheduleChatHeight);
  // パネルを切り替えたら、パネルの高さに合わせる。モバイルかどうかが変わったときも
  const stopWatch = watch([activePanel, () => layoutState.isMobile], () => void nextTick(updateChatHeight));
  updateChatHeight();

  return () => {
    stopWatch();
    media.removeEventListener("change", syncMobile);
    observer.disconnect();
    window.removeEventListener("resize", scheduleChatHeight);
    window.removeEventListener("orientationchange", scheduleChatHeight);
    window.visualViewport?.removeEventListener("resize", scheduleChatHeight);
    window.visualViewport?.removeEventListener("scroll", scheduleChatHeight);
    cancelAnimationFrame(metricsRaf);
    cancelAnimationFrame(scrollRaf);
    closeMobilePanel({ restoreFocus: false });
  };
}
