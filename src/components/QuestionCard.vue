<template>
  <article
    ref="cardElement"
    :class="[
      'q-card',
      { 'is-answered': answered },
      { 'is-selecting': selecting },
      { 'is-puq': pickup },
      { 'is-selected': isSelected },
      { 'is-live': isLive, 'now-displaying': isLive },
      { 'is-loading': isLoading },
    ]"
    :data-uid="uid"
    @click="handleClick"
  >
    <span class="status-text visually-hidden">{{ statusText }}</span>
    <div class="q-corner">
      <span
        v-if="group"
        class="q-group"
        role="text"
        :aria-label="'班番号 ' + group"
      >
        {{ group }}
      </span>
      <!-- チェックの状態は questionListState.checkedUids が持つ（まとめて未回答に戻す・全選択） -->
      <label class="q-check" :aria-label="statusText + 'の質問をバッチ選択'">
        <input
          type="checkbox"
          class="row-checkbox"
          :data-uid="uid"
          :checked="checked"
          @change="emit('check', uid, $event.target.checked)"
        />
        <span class="visually-hidden">選択</span>
      </label>
    </div>
    <header class="q-head">
      <div class="q-title">
        <span class="q-name">{{ name }}</span>
        <span v-if="genre" class="q-genre" :aria-label="'ジャンル ' + genre">{{ genre }}</span>
      </div>
    </header>
    <div class="q-text">{{ text }}</div>
    <div v-if="isLoading" class="q-loading-spinner" aria-label="更新中"></div>
  </article>
</template>

<script setup>
// 質問カード。props は文字列と真偽だけにして、中身が変わらないカードは描き直さない。
import { computed, ref, watch } from "vue";

const props = defineProps({
  uid: { type: String, required: true },
  name: { type: String, default: "—" },
  /** 表示するジャンル（「すべて」を見ているときだけ。空なら出さない） */
  genre: { type: String, default: "" },
  text: { type: String, default: "" },
  group: { type: String, default: "" },
  answered: { type: Boolean, default: false },
  selecting: { type: Boolean, default: false },
  pickup: { type: Boolean, default: false },
  isSelected: { type: Boolean, default: false },
  isLive: { type: Boolean, default: false },
  isLoading: { type: Boolean, default: false },
  shouldFlash: { type: Boolean, default: false },
  /** まとめて操作するためのチェック */
  checked: { type: Boolean, default: false },
});

const emit = defineEmits(["click", "check"]);
const cardElement = ref(null);

const statusText = computed(() => {
  if (props.selecting) return "送出準備中";
  if (props.answered) return "送出済";
  return "未送出";
});

const handleClick = (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest(".q-check")) return;
  emit("click", props.uid);
};

// 送出した直後に1回だけ光らせる
watch(
  () => props.shouldFlash,
  (newValue, oldValue) => {
    const element = cardElement.value;
    if (!newValue || oldValue || !element) return;
    element.classList.add("flash");
    element.addEventListener("animationend", () => element.classList.remove("flash"), { once: true });
  }
);
</script>

<style scoped>
.q-card.is-answered .q-name{
  background:linear-gradient(180deg, rgba(226,232,240,.22), rgba(148,163,184,.14));
  border-color:rgba(226,232,240,.5);
  color:#0f172a;
}
.q-card.is-selected .q-title::before,
.q-card.is-live .q-title::before{
  content:"STANDBY";
  padding:var(--padding-tag);
  border-radius:var(--radius-pill);
  background:var(--color-standby);
  color:#fff;
  font-size:var(--font-size-caption);
  font-weight:700;
  letter-spacing:0.0625em;
}
.q-card.is-live .q-title::before{
  content:"ON AIR";
  background:var(--color-onair);
}
.q-card.is-live .q-name{
  background:linear-gradient(180deg, rgba(248,113,113,.18), rgba(127,29,29,.12));
  border-color:rgba(248,113,113,.45);
  color:#fff5f5;
}
.q-card.is-puq .q-name{
  background:linear-gradient(180deg, rgba(253,186,116,.28), rgba(217,119,6,.18));
  border-color:rgba(251,191,36,.55);
  color:#fff7ed;
  box-shadow:0 0 0 0.0625rem rgba(251,191,36,.35) inset;
}
.q-card.is-puq.is-answered .q-name{
  background:linear-gradient(180deg, rgba(254,240,138,.38), rgba(217,119,6,.22));
  border-color:rgba(217,119,6,.6);
  color:#78350f;
}
.q-card.is-loading .q-loading-spinner{
  position:absolute;
  top:50%;
  left:50%;
  width:clamp(2rem, 3.4vw,4rem);
  height:clamp(2rem, 3.4vw,4rem);
  border:0.25rem solid rgba(231,236,251,.18);
  border-top-color:var(--accent, #1ec8ff);
  border-radius:50%;
  animation:spin 1s linear infinite;
  z-index:2;
  box-shadow:0 0 0 0.0625rem rgba(12,18,34,.4);
  transform:translate(-50%, -50%);
}
.q-head{
  grid-area:head;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:var(--space-related);
}
.q-title{
  flex:1 1 auto;
  min-width:0;
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
}
.q-name{
  display:inline-flex;
  align-items:center;
  gap:var(--space-inner);
  padding:var(--padding-tag);
  border-radius:64rem;
  background:linear-gradient(180deg, rgba(30,200,255,.16), rgba(20,120,210,.08));
  border:0.0625rem solid rgba(58,152,220,.45);
  font-weight:600;
  letter-spacing:0.03125em;
  font-size:0.75rem;
}
.q-genre{
  display:inline-flex;
  align-items:center;
  gap:var(--space-inner);
  padding:var(--padding-tag);
  border-radius:64rem;
  border:0.0625rem solid rgba(79,140,210,.42);
  background:linear-gradient(180deg, rgba(32,116,196,.18), rgba(22,86,156,.12));
  font-size:0.75rem;
  font-weight:600;
  letter-spacing:0.0625em;
  color:rgba(216,236,255,.92);
}
.q-corner{
  grid-area:check;
  display:flex;
  align-items:center;
  gap:var(--space-related);
}
.q-group{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  min-width:4em;
  padding:var(--padding-tag);
  border-radius:var(--radius-tag);
  background:linear-gradient(180deg, rgba(255,200,0,.16), rgba(255,200,0,.06));
  border:0.0625rem solid rgba(255,200,0,.35);
  color:#ffe9a6;
  font-weight:700;
  letter-spacing:0.0625em;
}
.q-text{
  grid-area:text;
  font-size:0.875rem;
  line-height:1.6;
  letter-spacing:0.0078125em;
  color:#f5f8ff;
}
</style>
