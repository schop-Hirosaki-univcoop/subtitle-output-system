<!-- ChatPanel.vue: オペレーターチャットの中身（見出し・メッセージ・右クリックのメニュー・入力欄）。
  外側の <section id="flow-chat-panel"> は operator.html に置いたまま（events 画面が、高さの見張りに使う）。
  #flow-chat-scroll と #flow-chat-input は、events 画面のキー操作（/・M・↑↓でのスクロール）が使う -->
<template>
  <div class="chat-panel__header">
    <div class="chat-panel__heading">
      <h2 id="flow-chat-title">オペレーターチャット</h2>
      <span class="chat-status" aria-live="polite">{{ statusLabel }}</span>
    </div>
    <div class="chat-attention" role="status" aria-live="polite" :hidden="state.attention <= 0">
      <span class="chat-attention__label">新着</span>
      <span class="chat-attention__count">{{ state.attention > 0 ? countLabel(state.attention) : '' }}</span>
      <span class="visually-hidden">{{ state.attention > 0 ? `新着メッセージが${state.attention > 99 ? '99件以上' : `${state.attention}件`}あります` : '' }}</span>
    </div>
  </div>
  <div class="chat-panel__body">
    <div
      id="flow-chat-scroll"
      ref="scroller"
      class="chat-scroll"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      tabindex="0"
      @scroll="onScroll"
    >
      <p v-if="!state.messages.length" class="chat-empty">まだメッセージがありません。最初のメッセージを送信しましょう。</p>
      <div class="chat-messages" @click="closeMenu">
        <template v-for="item in items" :key="item.key">
          <div v-if="item.kind === 'date'" class="chat-info">
            <time :datetime="item.dateTime">{{ item.label }}</time>
          </div>
          <article
            v-else
            class="chat-message"
            :class="{ 'chat-message--self': item.self, 'chat-message--menu-open': state.menu.open && state.menu.messageId === item.id }"
            :data-message-id="item.id"
            @contextmenu.prevent="openMenu(item, $event)"
          >
            <span class="chat-message__author">{{ item.author }}</span>
            <div class="chat-message__bubble-wrap">
              <div class="chat-message__bubble">
                <blockquote v-if="item.quote" class="chat-message__quote" :data-reply-id="item.quote.id || null">
                  <span v-if="item.quote.author" class="chat-message__quote-author">{{ item.quote.author }}</span>
                  <p class="chat-message__quote-text">{{ item.quote.text }}</p>
                </blockquote>
                <p class="chat-message__body">{{ item.body }}</p>
              </div>
              <time class="chat-message__time" :datetime="item.dateTime || null">{{ item.time }}</time>
            </div>
          </article>
        </template>
      </div>
    </div>
    <button class="chat-unread" type="button" :hidden="state.scrollUnread <= 0" @click="actions.scrollToLatest()">
      新着メッセージ <span>{{ countLabel(state.scrollUnread) }}</span>
    </button>
    <div
      ref="menu"
      class="chat-context"
      role="menu"
      :hidden="!state.menu.open"
      :style="menuStyle"
    >
      <button type="button" class="chat-context__item" role="menuitem" @click="runMenu(actions.reply)">リプライ</button>
      <button type="button" class="chat-context__item" role="menuitem" @click="runMenu(actions.copy)">コピー</button>
      <button v-if="menuIsSelf" type="button" class="chat-context__item" role="menuitem" @click="runMenu(actions.cancelMessage)">
        送信取り消し
      </button>
    </div>
  </div>
  <form class="chat-form" :class="{ 'is-disabled': !state.enabled }" novalidate @submit.prevent="actions.submit()">
    <label class="visually-hidden" for="flow-chat-input">メッセージ</label>
    <div class="chat-composer">
      <div class="chat-composer__input">
        <div v-if="state.replyTarget" class="chat-reply" :data-reply-id="state.replyTarget.id">
          <span class="chat-reply__bar" aria-hidden="true"></span>
          <div class="chat-reply__content">
            <span class="chat-reply__author">{{ state.replyTarget.author || '不明なユーザー' }}</span>
            <p class="chat-reply__text">{{ replyExcerpt(state.replyTarget.message) }}</p>
          </div>
          <button type="button" class="chat-reply__dismiss" aria-label="引用をキャンセル" @click="cancelReply">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <textarea
          id="flow-chat-input"
          ref="input"
          v-model="state.draft"
          class="chat-input input"
          name="message"
          rows="1"
          maxlength="500"
          :placeholder="state.enabled ? 'メッセージを入力' : 'ログインするとメッセージを送信できます'"
          :disabled="!state.enabled"
          @input="state.error = ''"
          @keydown.enter.ctrl.exact.prevent="actions.submit()"
          @keydown.enter.meta.exact.prevent="actions.submit()"
        ></textarea>
      </div>
      <button class="chat-composer__submit" type="submit" :disabled="!canSend">送信</button>
    </div>
    <div class="chat-form__footer">
      <p class="chat-error" role="alert" :hidden="!state.error">{{ state.error }}</p>
      <p class="chat-form__shortcut" aria-hidden="true"><kbd>/</kbd> で入力にフォーカス, <kbd>Ctrl</kbd><span class="kbd-separator">/</span><kbd>⌘</kbd><kbd>Enter</kbd> で送信, <kbd>Esc</kbd> で入力から回復, <kbd>M</kbd> でフォーカスを戻す</p>
    </div>
  </form>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  chatState as state,
  useChatActions,
  buildChatItems,
  chatStatusLabel,
  replyExcerpt,
  canSendChat,
  countLabel
} from '../../events/chat-state.js';

const actions = useChatActions();
const scroller = ref(null);
const menu = ref(null);
const input = ref(null);

const items = computed(() => buildChatItems(state.messages, state.currentUid));
const statusLabel = computed(() => chatStatusLabel(state.status));
const canSend = computed(() => canSendChat(state));
const menuStyle = computed(() => ({ left: `${state.menu.x}px`, top: `${state.menu.y}px` }));
const menuIsSelf = computed(() => {
  const message = state.messages.find((entry) => entry.id === state.menu.messageId);
  return Boolean(message && state.currentUid && message.uid === state.currentUid);
});

function closeMenu() {
  if (state.menu.open) state.menu = { open: false, messageId: '', x: 0, y: 0 };
}

/** 右クリックした所にメニューを出す。チャットの枠からはみ出すときは、内側に寄せる */
async function openMenu(item, event) {
  const panel = scroller.value?.closest('.chat-panel');
  if (!panel) return;
  const panelRect = panel.getBoundingClientRect();
  state.menu = { open: true, messageId: item.id, x: event.clientX - panelRect.left, y: event.clientY - panelRect.top };
  await nextTick();
  const menuRect = menu.value?.getBoundingClientRect();
  if (!menuRect) return;
  const gap = 8;
  if (state.menu.x + menuRect.width > panelRect.width) state.menu.x = Math.max(panelRect.width - menuRect.width - gap, 0);
  if (state.menu.y + menuRect.height > panelRect.height) state.menu.y = Math.max(panelRect.height - menuRect.height - gap, 0);
}

async function runMenu(action) {
  const id = state.menu.messageId;
  closeMenu();
  if (id) await action(id);
}

function onScroll() {
  closeMenu();
  actions.onScroll();
}

function cancelReply() {
  actions.cancelReply();
  input.value?.focus();
}

// メニューの外を押す・N で閉じる（Esc はフルスクリーンの解除に使うので N）
function onPointerDown(event) {
  if (!state.menu.open || !(event.target instanceof Element)) return;
  if (menu.value?.contains(event.target)) return;
  if (event.target.closest(`[data-message-id="${CSS.escape(state.menu.messageId)}"]`)) return;
  closeMenu();
}
function onKeydown(event) {
  if (!state.menu.open) return;
  if ((event.key === 'n' || event.key === 'N') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    closeMenu();
  }
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKeydown, true);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown);
  document.removeEventListener('keydown', onKeydown, true);
});
</script>
