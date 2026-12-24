// layout-state.js: events の画面のレイアウトの状態です（EventsWorkspace.vue が描く）。動きは src/events/layout.js。
// モバイル（幅 64em＝1024px 以下）では、サイドバーとチャットを、ボタンで開く重ねたパネルにする。
import { reactive, computed } from "vue";
import { chatUnreadCount } from "./chat.js";

// style.css の「@media (max-width: 64em)」と同じ幅にする（違うと、CSS はモバイルの見た目なのに、ボタンを押しても開かない幅ができる。
// tests/events-layout.test.mjs で確かめる）
export const MOBILE_QUERY = "(max-width: 64em)";

export const layoutState = reactive({
  /** モバイルの幅か */
  isMobile: false,
  /** 開いているモバイルのパネル（"sidebar"・"chat"・""） */
  mobilePanel: ""
});

/**
 * モバイルのパネル（サイドバー・チャット）の印。モバイルでは、開いていないものを読み上げから外す
 * @param {"sidebar" | "chat"} target
 */
export function mobilePanelAttrs(target) {
  const open = layoutState.isMobile && layoutState.mobilePanel === target;
  return {
    class: { "is-mobile-open": open },
    "data-mobile-open": open ? "true" : undefined,
    "aria-hidden": layoutState.isMobile ? (open ? "false" : "true") : undefined
  };
}

/** モバイルのチャットのボタンの「新着」の印（チャットを開いていないときだけ出す） */
export const mobileChatBadge = computed(() => {
  const count = chatUnreadCount.value;
  const show = layoutState.isMobile && layoutState.mobilePanel !== "chat" && count > 0;
  return {
    show,
    text: show ? (count > 99 ? "99+" : String(count)) : "",
    announce: count > 0 ? `新着メッセージが${count > 99 ? "99件以上" : `${count}件`}あります` : ""
  };
});
