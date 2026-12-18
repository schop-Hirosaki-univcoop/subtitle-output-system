<template>
  <!-- key は UID だけ（状態が変わってもカードを作り直さず、変わったところだけ描き直す） -->
  <QuestionCard
    v-for="card in cards"
    :key="card.uid"
    :uid="card.uid"
    :name="card.name"
    :genre="card.genre"
    :text="card.text"
    :group="card.group"
    :answered="card.answered"
    :selecting="card.selecting"
    :pickup="card.pickup"
    :is-selected="selectedUid === card.uid"
    :is-live="isLiveQuestion(card.question, liveRef)"
    :is-loading="loadingUids.has(card.uid)"
    :should-flash="lastDisplayedUid != null && String(lastDisplayedUid) === card.uid"
    @click="handleCardClick"
  />
</template>

<script setup>
// 質問一覧。OperatorApp の state を読み取って描画し、選択状態を state.selectedRowData に書き戻します。
// OperatorApp は Vue の外で state を書き換えるため、次の2つをきっかけに state を読み直します。
// - app.questionListRefresh（renderQuestions から呼ばれる）
// - この一覧が読むプロパティへの代入（state-observer.js で検知。ログアウト時の state の作り直しも含む）
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from "vue";
import QuestionCard from "./QuestionCard.vue";
import { useOperatorApp } from "../composables/useOperatorApp.js";
import {
  resolveNormalScheduleKey,
  loadingUids as moduleLoadingUids,
  loadingUidStates as moduleLoadingUidStates,
} from "../../scripts/operator/questions.js";
import { formatOperatorName, resolveGenreLabel } from "../../scripts/operator/utils.js";
import {
  buildSelectedRowData,
  filterQuestionList,
  isLiveQuestion,
  isPickUpQuestion,
  isViewingAllGenres,
  normalizeLiveReference,
  resolveDisplayScheduleKey,
} from "../../scripts/operator/question-list-model.js";
import { observeProperties } from "../../scripts/operator/state-observer.js";

// 一覧の表示に使う OperatorApp のプロパティ。代入されたら読み直します。
// resolveNormalScheduleKey・getCurrentScheduleKey が読むものも含めています。
const OBSERVED_APP_KEYS = ["state", "pageContext", "operatorPresenceSessionId"];
const OBSERVED_STATE_KEYS = [
  "allQuestions",
  "selectedRowData",
  "lastDisplayedUid",
  "renderState",
  "displaySession",
  "currentSubTab",
  "currentGenre",
  "currentSchedule",
  "committedScheduleKey",
  "lastNormalSchedule",
  "activeEventId",
  "activeScheduleId",
  "activeScheduleLabel",
  "scheduleMetadata"
];

const { app } = useOperatorApp();

// 質問は数が多いので、Vue に深く見張らせない（読み直すたびに配列ごと入れ替える）
const questions = shallowRef([]);
const selectedUid = ref(null);
const liveRef = ref(normalizeLiveReference(null));
const lastDisplayedUid = ref(null);
const loadingUids = ref(new Set());

// フィルタリング用の状態
const currentTab = ref("all");
const selectedGenre = ref("");
const selectedSchedule = ref("");

let refreshQueued = false;
let stopObservingApp = null;
let stopObservingState = null;

const viewingAllGenres = computed(() => isViewingAllGenres(selectedGenre.value));

const filteredQuestions = computed(() =>
  filterQuestionList(questions.value, {
    subTab: currentTab.value,
    genre: selectedGenre.value,
    scheduleKey: selectedSchedule.value,
  })
);

/** カードに渡す値（文字列と真偽だけ。同じ値ならカードは描き直さない） */
const cards = computed(() =>
  filteredQuestions.value.map((question) => ({
    question,
    uid: String(question.UID),
    name: formatOperatorName(question["ラジオネーム"]) || "—",
    genre: viewingAllGenres.value
      ? resolveGenreLabel(String(question["ジャンル"] ?? "").trim() || "その他")
      : "",
    text: String(question["質問・お悩み"] ?? "").trim(),
    group: String(question["班番号"] ?? "").trim(),
    answered: Boolean(question["回答済"]),
    selecting: Boolean(question["選択中"]),
    pickup: isPickUpQuestion(question),
  }))
);

/**
 * 操作パネルの状態（ボタンの有効・無効、一括選択）を更新します。
 * refreshActionPanel は OperatorApp に結び付けられていて、app を自動で先頭の引数に渡すため、引数は付けません。
 */
function syncActionPanel() {
  const operatorApp = app.value;
  if (!operatorApp) return;
  operatorApp.refreshActionPanel?.();
}

/**
 * 選択中の質問を最新の内容で state.selectedRowData に書き戻します。
 * 絞り込みで一覧から外れた場合は選択を解除します。
 */
function syncSelection() {
  const state = app.value?.state;
  if (!state) return;
  const uid = selectedUid.value;
  const visible = uid
    ? filteredQuestions.value.find((item) => String(item.UID) === uid)
    : null;
  const next = visible ? buildSelectedRowData(visible) : null;
  // 代入すると読み直しが起きるため、内容が変わったときだけ書き戻します
  if (!isSameRowData(state.selectedRowData, next)) {
    state.selectedRowData = next;
  }
}

function isSameRowData(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] === b[key]);
}

/**
 * ローディング表示（未回答に戻す操作の反映待ち）を同期し、反映済みのものを解除します。
 */
function syncLoadingUids() {
  moduleLoadingUids.forEach((uid) => {
    const question = questions.value.find((q) => String(q.UID) === uid);
    const loadingState = moduleLoadingUidStates.get(uid);
    if (
      question &&
      loadingState &&
      loadingState.expectedAnswered === false &&
      loadingState.previousAnswered === true &&
      !question["回答済"]
    ) {
      moduleLoadingUids.delete(uid);
      moduleLoadingUidStates.delete(uid);
    }
  });
  loadingUids.value = new Set(moduleLoadingUids);
}

/**
 * OperatorApp の state を読み直して表示を更新します。
 */
function updateQuestions() {
  const state = app.value?.state;
  if (!state) return;

  const allQuestions = Array.isArray(state.allQuestions) ? state.allQuestions : [];
  // OperatorApp はレコードを直接書き換えるため、配列を作り直して変更を Vue に伝えます（レコードの中身はカードに渡す値で比べる）
  questions.value = allQuestions.slice();

  selectedUid.value = state.selectedRowData ? String(state.selectedRowData.uid || "") : null;
  liveRef.value = normalizeLiveReference(
    state.renderState?.nowShowing || state.displaySession?.nowShowing || null
  );
  lastDisplayedUid.value = state.lastDisplayedUid || null;

  currentTab.value = state.currentSubTab || "all";
  selectedGenre.value = typeof state.currentGenre === "string" ? state.currentGenre.trim() : "";
  // テロップ操作パネルの日程を優先し、無ければ選択中の日程を使います
  selectedSchedule.value =
    resolveDisplayScheduleKey(state.displaySession) || resolveNormalScheduleKey(app.value);

  syncLoadingUids();

  // filteredQuestions（computed）が更新されてから選択状態と操作パネルを同期します
  nextTick(() => {
    syncSelection();
    syncActionPanel();
  });
}

/**
 * 再描画の依頼（renderQuestions とプロパティへの代入から呼ばれる）。同じタイミングの依頼は1回にまとめます。
 */
function requestRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  queueMicrotask(() => {
    refreshQueued = false;
    updateQuestions();
  });
}

function clearSelection() {
  if (!app.value) return;
  selectedUid.value = null;
  app.value.state.selectedRowData = null;
  app.value.refreshActionPanel?.();
}

function handleCardClick(uid) {
  if (!app.value) return;
  const question = filteredQuestions.value.find((item) => String(item.UID) === uid);
  if (!question) return;
  // 選択中のカードをもう一度クリックした場合は選択解除
  if (selectedUid.value === uid) {
    clearSelection();
    return;
  }
  selectedUid.value = uid;
  app.value.state.selectedRowData = buildSelectedRowData(question);
  app.value.refreshActionPanel?.();
}

// 余白クリックで選択解除
function handleContainerClick(event) {
  const target = event.target;
  if (
    target instanceof Element &&
    !target.closest(".q-card") &&
    !target.closest(".row-checkbox") &&
    !target.closest(".q-check")
  ) {
    clearSelection();
  }
}

// ESCキーで選択解除
function handleKeydown(event) {
  if (event.key === "Escape" && selectedUid.value) {
    clearSelection();
  }
}

// flash アニメーションを1回だけ表示するため、表示された直後に lastDisplayedUid を消します
watch(
  () => lastDisplayedUid.value,
  (newValue) => {
    if (newValue && app.value?.state) {
      nextTick(() => {
        if (app.value?.state) {
          app.value.state.lastDisplayedUid = null;
        }
      });
    }
  }
);

function observeState(state) {
  stopObservingState?.();
  stopObservingState = observeProperties(state, OBSERVED_STATE_KEYS, requestRefresh);
}

onMounted(() => {
  const operatorApp = app.value;
  if (!operatorApp) return;
  operatorApp.questionListRefresh = requestRefresh;
  // renderQuestions を呼ばずに state を変える経路もあるため、プロパティへの代入も検知します
  observeState(operatorApp.state);
  stopObservingApp = observeProperties(operatorApp, OBSERVED_APP_KEYS, (key, value) => {
    if (key === "state") {
      observeState(value);
    }
    requestRefresh();
  });
  updateQuestions();
  operatorApp.dom?.cardsContainer?.addEventListener("click", handleContainerClick);
  document.addEventListener("keydown", handleKeydown);
});

onUnmounted(() => {
  const operatorApp = app.value;
  stopObservingApp?.();
  stopObservingApp = null;
  stopObservingState?.();
  stopObservingState = null;
  if (operatorApp) {
    if (operatorApp.questionListRefresh === requestRefresh) {
      operatorApp.questionListRefresh = null;
    }
    operatorApp.dom?.cardsContainer?.removeEventListener("click", handleContainerClick);
  }
  document.removeEventListener("keydown", handleKeydown);
});
</script>
