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

<style scoped>
.chat-form__shortcut{
  font-size:0.75rem;
  color:rgba(230,238,247,.6);
}
.chat-panel__header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:var(--space-item);
}
.chat-panel__heading{
  display:flex;
  align-items:baseline;
  gap:var(--space-related);
  flex-wrap:wrap;
}
.chat-attention{
  display:inline-flex;
  align-items:center;
  gap:var(--space-inner);
  padding:var(--padding-chip);
  border-radius:64rem;
  background:linear-gradient(145deg, rgba(252,96,120,.28), rgba(216,64,128,.22));
  color:#ffe6ef;
  font-size:0.75rem;
  font-weight:600;
  letter-spacing:0.015625em;
  box-shadow:0 1rem 2rem rgba(248,72,128,.28), 0 0 0 0.0625rem rgba(252,120,168,.5);
}
.chat-attention__label{
  text-transform:none;
}
.chat-attention__count{
  font-size:0.75rem;
  font-weight:700;
  letter-spacing:0.0078125em;
}
.chat-status{
  font-size:0.75rem;
  color:var(--muted);
}
.chat-panel__body{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  min-height:0;
  flex:1 1 auto;
}
.chat-scroll{
  position:relative;
  min-height:0;
  flex:1 1 auto;
  height:100%;
  overflow:auto;
}
.chat-scroll:focus-visible{
  outline:0.125rem solid rgba(72,132,220,.6);
  outline-offset:0.125rem;
}
.chat-messages{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  padding:0;
}
.chat-info{
  position:relative;
  display:flex;
  align-items:center;
  gap:var(--space-related);
  color:rgba(194,214,244,.75);
  font-size:0.75rem;
  letter-spacing:0.015625em;
  text-align:center;
}
.chat-info::before,
.chat-info::after{
  content:"";
  flex:1 1 auto;
  border-top:0.0625rem solid rgba(110,140,190,.35);
  opacity:.85;
}
.chat-empty{
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem dashed rgba(120,160,220,.45);
  background:rgba(14,28,46,.6);
  color:rgba(214,230,255,.8);
  font-size:0.75rem;
}
.chat-message{
  position:relative;
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  align-items:flex-start;
  align-self:flex-start;
  max-width:100%;
  color:#f0f6ff;
  isolation:isolate;
}
.chat-message--self{
  align-items:flex-end;
  align-self:flex-end;
}
.chat-message__author{
  display:block;
  font-weight:600;
  font-size:0.75rem;
  color:#f8fbff;
}
.chat-message--self .chat-message__author{
  text-align:right;
  align-self:flex-end;
}
.chat-message__bubble-wrap{
  display:flex;
  align-items:flex-end;
  gap:var(--space-related);
  min-width:0;
}
.chat-message--self .chat-message__bubble-wrap{
  flex-direction:row-reverse;
}
.chat-message__bubble{
  position:relative;
  flex:1 1 auto;
  min-width:0;
  padding:var(--padding-control);
  border-radius:var(--radius-control) var(--radius-control) var(--radius-control) 0.0625rem; /* 左下はしっぽ（小さくする） */
  border:0.0625rem solid var(--bubble-border, rgba(86,132,194,.45));
  background:var(--bubble-bg, linear-gradient(180deg, rgba(18,34,58,.82), rgba(8,18,32,.78)));
  box-shadow:0 1rem 2rem rgba(4,12,28,.32), inset 0 0.0625rem 0 rgba(255,255,255,.03);
  isolation:isolate;
  max-width:min(32rem, 85%);
  overflow:hidden;
  display: flex;
  flex-direction: column;
  gap: var(--space-related);
}
.chat-message--self .chat-message__bubble{
  --bubble-border: rgba(90,172,255,.55);
  --bubble-bg: linear-gradient(180deg, rgba(30,70,118,.88), rgba(16,32,60,.82));
  border-radius:var(--radius-control) 0.0625rem var(--radius-control) var(--radius-control); /* 右上はしっぽ（小さくする） */
  box-shadow:0 1rem 2rem rgba(8,24,52,.42);
}
.chat-message__time{
  flex:0 0 auto;
  font-size:0.75rem;
  font-variant-numeric:tabular-nums;
  color:rgba(188,210,242,.75);
  white-space:nowrap;
}
.chat-message--self .chat-message__time{
  color:rgba(210,228,255,.75);
  text-align:right;
}
.chat-message__body{
  margin:0;
  white-space:pre-wrap;
  word-break:break-word;
  line-height:1.6;
}
.chat-message__quote{
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border-left:0.25rem solid rgba(90,140,210,.45);
  background:rgba(12,24,44,.72);
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
}
.chat-message--self .chat-message__quote{
  border-left-color:rgba(110,170,255,.55);
  background:rgba(24,48,84,.72);
}
.chat-message__quote-author{
  font-size:0.75rem;
  font-weight:600;
  color:rgba(220,236,255,.85);
}
.chat-message__quote-text{
  margin:0;
  font-size:0.75rem;
  line-height:1.5;
  color:rgba(206,222,248,.88);
  white-space:pre-wrap;
  word-break:break-word;
}
.chat-message--menu-open .chat-message__bubble{
  box-shadow:0 0 0 0.125rem rgba(104,168,255,.5), 0 1rem 2rem rgba(8,24,52,.42);
}
.chat-context{
  position:absolute;
  min-width:8rem;
  padding:var(--padding-chip);
  border-radius:var(--radius-chip);
  border:0.0625rem solid rgba(90,140,210,.55);
  background:rgba(8,20,38,.95);
  box-shadow:0 1rem 2rem rgba(4,12,28,.5);
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  z-index:20;
}
.chat-context__item{
  width:100%;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0;
  background:transparent;
  color:#eaf4ff;
  font:inherit;
  text-align:left;
  cursor:pointer;
  transition:background-color .16s ease, color .16s ease;
}
.chat-context__item:hover,
.chat-context__item:focus-visible{
  background:rgba(82,132,210,.28);
  outline:none;
}
.chat-context__item[disabled]{
  opacity:.45;
  cursor:default;
  pointer-events:none;
}
@media (max-width: 32em) {
  .chat-message__bubble{
      max-width:calc(100% - 1rem);
    }
  .chat-composer{
      flex-direction:column;
      align-items:stretch;
      gap:var(--space-related);
    }
  .chat-composer__input{
      width:100%;
    }
  .chat-composer__submit{
      width:100%;
    }
}
.chat-unread{
  align-self:center;
  padding:var(--padding-tag);
  border-radius:64rem;
  border:0.0625rem solid rgba(90,172,255,.6);
  background:rgba(18,40,72,.85);
  color:#ecf6ff;
  font-size:0.75rem;
  cursor:pointer;
  transition:transform .2s ease, box-shadow .2s ease;
}
.chat-unread:hover{
  transform:translateY(-0.0625rem);
  box-shadow:0 1rem 2rem rgba(8,20,40,.35);
}
.chat-unread:focus-visible{
  outline:0.125rem solid rgba(120,176,240,.9);
  outline-offset:0.125rem;
}
.chat-form{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
}
.chat-form.is-disabled{
  opacity:.65;
}
.chat-composer{
  display:flex;
  gap:var(--space-related);
  align-items:flex-end;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(82,128,194,.6);
  background:linear-gradient(180deg, rgba(20,32,54,.92), rgba(8,16,32,.9));
  box-shadow:0 1rem 2rem rgba(8,20,48,.38), inset 0 0.0625rem 0 rgba(255,255,255,.04);
}
.chat-composer__input{
  flex:1 1 auto;
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  min-width:0;
}
.chat-composer:focus-within{
  border-color:rgba(122,182,252,.85);
  box-shadow:0 1rem 4rem rgba(12,34,74,.45), inset 0 0.0625rem 0 rgba(255,255,255,.05), 0 0 0 0.25rem rgba(74,148,244,.28);
}
.chat-form.is-disabled .chat-composer{
  opacity:.7;
}
.chat-form.is-disabled .chat-form__shortcut{
  opacity:.6;
}
.chat-input{
  resize:none;
  /* 入力に合わせて5行まで伸ばす（それより長いとスクロール） */
  field-sizing:content;
  min-height:2em;
  max-height:calc(2em * 5);
  width:100%;
  padding:0;
  border:none;
  background:transparent;
  color:#f4f8ff;
  line-height:1.65;
  font-size:0.75rem;
  box-shadow:none;
  overflow-y:auto;
}
.chat-input:focus-visible{
  border:none;
  box-shadow:none;
}
.chat-input::placeholder{
  color:rgba(184,204,236,.55);
}
.chat-reply{
  position:relative;
  display:flex;
  align-items:flex-start;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(90,140,210,.45);
  background:rgba(16,34,62,.65);
  color:#e8f2ff;
}
.chat-reply__bar{
  flex:0 0 auto;
  width:0.25rem;
  border-radius:64rem;
  background:linear-gradient(180deg, rgba(90,150,230,.9), rgba(60,120,210,.7));
  align-self:stretch;
}
.chat-reply__content{
  flex:1 1 auto;
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  min-width:0;
}
.chat-reply__author{
  font-size:0.75rem;
  font-weight:600;
  color:rgba(220,236,255,.88);
}
.chat-reply__text{
  margin:0;
  font-size:0.75rem;
  line-height:1.45;
  color:rgba(206,222,248,.85);
  white-space:pre-wrap;
  word-break:break-word;
}
.chat-reply__dismiss{
  flex:0 0 auto;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  width:2rem;
  height:2rem;
  border:0;
  padding:0;
  border-radius:0;
  background:transparent;
  color:rgba(210,224,248,.65);
  cursor:pointer;
  transition:background-color .16s ease, color .16s ease;
}
.chat-reply__dismiss:hover,
.chat-reply__dismiss:focus-visible{
  background:rgba(88,140,220,.18);
  color:rgba(236,246,255,.9);
  outline:none;
}
.chat-reply__dismiss:focus-visible{
  box-shadow:0 0 0 0.125rem rgba(120,180,255,.35);
}
.chat-composer__submit{
  flex:0 0 auto;
  align-self:center;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid rgba(98,162,255,.7);
  background:linear-gradient(180deg, rgba(60,130,230,.95), rgba(30,90,200,.92));
  color:#f8fbff;
  font-weight:600;
  font-size:0.75rem;
  letter-spacing:0.015625em;
  cursor:pointer;
  transition:transform .18s ease, box-shadow .18s ease, background .2s ease, border-color .2s ease;
  box-shadow:0 1rem 2rem rgba(22,60,120,.4);
}
.chat-composer__submit:hover:not(:disabled){
  transform:translateY(-0.0625rem);
  background:linear-gradient(180deg, rgba(74,148,244,.98), rgba(38,108,220,.94));
  box-shadow:0 1rem 2rem rgba(24,66,130,.45);
}
.chat-composer__submit:focus-visible{
  outline:0.125rem solid rgba(120,188,255,.8);
  outline-offset:0.125rem;
}
.chat-composer__submit:disabled{
  cursor:not-allowed;
  opacity:.6;
  box-shadow:none;
}
.chat-form__footer{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-inner) var(--space-item);
  padding:0;
}
.chat-error{
  margin:0 auto 0 0;
  color:var(--danger);
  font-size:0.75rem;
}
.chat-form__shortcut{
  margin:0 0 0 auto;
  font-size:0.75rem;
  color:rgba(176,198,230,.66);
  letter-spacing:0.0078125em;
}
.chat-input:disabled{
  cursor:not-allowed;
  color:rgba(170,190,220,.6);
}
.chat-panel__body::-webkit-scrollbar,
.chat-scroll::-webkit-scrollbar{
  width:0.5rem;
}
.chat-panel__body::-webkit-scrollbar-track,
.chat-scroll::-webkit-scrollbar-track{
  background:rgba(12,24,40,.6);
  border-radius:var(--radius-pill);
}
.chat-panel__body::-webkit-scrollbar-thumb,
.chat-scroll::-webkit-scrollbar-thumb{
  background:rgba(88,132,194,.55);
  border-radius:var(--radius-pill);
}
@media (max-width: 64em) {
  .chat-scroll{
      flex:initial;
      height:auto;
    }
  .chat-panel__body{
      flex:initial;
    }
}
</style>
