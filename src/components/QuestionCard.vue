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
