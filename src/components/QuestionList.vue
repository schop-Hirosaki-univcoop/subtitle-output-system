<template>
  <QuestionCard
    v-for="question in filteredQuestions"
    :key="`${question.UID}-${question['回答済']}-${question['選択中']}`"
    :question="question"
    :is-selected="selectedUid === String(question.UID)"
    :is-live="isLiveQuestion(question, liveRef)"
    :is-loading="loadingUids.has(String(question.UID))"
    :should-flash="lastDisplayedUid === question.UID"
    :show-genre="viewingAllGenres"
    :viewing-all-genres="viewingAllGenres"
    @click="handleCardClick"
  />
</template>

<script setup>
// 質問一覧。OperatorApp の state を読み取って描画し、選択状態を state.selectedRowData に書き戻します。
// OperatorApp は Vue の外で state を書き換えるため、app.questionListRefresh（renderQuestions から呼ばれる）と
// 定期更新の両方で state を読み直します。
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from "vue";
import QuestionCard from "./QuestionCard.vue";
import { useOperatorApp } from "../composables/useOperatorApp.js";
import {
  resolveNormalScheduleKey,
  loadingUids as moduleLoadingUids,
  loadingUidStates as moduleLoadingUidStates,
} from "../../scripts/operator/questions.js";
import {
  buildSelectedRowData,
  filterQuestionList,
  isLiveQuestion,
  isViewingAllGenres,
  normalizeLiveReference,
  resolveDisplayScheduleKey,
} from "../../scripts/operator/question-list-model.js";

const REFRESH_INTERVAL_MS = 100;

const { app } = useOperatorApp();

const questions = ref([]);
const selectedUid = ref(null);
const liveRef = ref(normalizeLiveReference(null));
const lastDisplayedUid = ref(null);
const loadingUids = ref(new Set());

// フィルタリング用の状態
const currentTab = ref("all");
const selectedGenre = ref("");
const selectedSchedule = ref("");

let updateInterval = null;
let refreshQueued = false;

const viewingAllGenres = computed(() => isViewingAllGenres(selectedGenre.value));

const filteredQuestions = computed(() =>
  filterQuestionList(questions.value, {
    subTab: currentTab.value,
    genre: selectedGenre.value,
    scheduleKey: selectedSchedule.value,
  })
);

/**
 * 操作パネルの状態（ボタンの有効・無効、一括選択）を更新します。
 */
function syncActionPanel() {
  const operatorApp = app.value;
  if (!operatorApp) return;
  operatorApp.updateActionAvailability?.(operatorApp);
  operatorApp.syncSelectAllState?.(operatorApp);
  operatorApp.updateBatchButtonVisibility?.(operatorApp);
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
  state.selectedRowData = visible ? buildSelectedRowData(visible) : null;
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
  // OperatorApp はレコードを直接書き換えるため、毎回コピーして変更を Vue に伝えます
  questions.value = allQuestions.map((q) => ({ ...q }));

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
 * renderQuestions から呼ばれる再描画の依頼。同じタイミングの依頼は1回にまとめます。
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
  app.value.updateActionAvailability?.(app.value);
}

function handleCardClick(question) {
  if (!app.value) return;
  const uid = String(question.UID);
  // 選択中のカードをもう一度クリックした場合は選択解除
  if (selectedUid.value === uid) {
    clearSelection();
    return;
  }
  selectedUid.value = uid;
  app.value.state.selectedRowData = buildSelectedRowData(question);
  app.value.updateActionAvailability?.(app.value);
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

onMounted(() => {
  const operatorApp = app.value;
  if (!operatorApp) return;
  operatorApp.questionListRefresh = requestRefresh;
  updateQuestions();
  // OperatorApp が renderQuestions を呼ばずに state を変える経路もあるため、定期的にも読み直します
  updateInterval = setInterval(updateQuestions, REFRESH_INTERVAL_MS);
  operatorApp.dom?.cardsContainer?.addEventListener("click", handleContainerClick);
  document.addEventListener("keydown", handleKeydown);
});

onUnmounted(() => {
  const operatorApp = app.value;
  if (updateInterval) {
    clearInterval(updateInterval);
    updateInterval = null;
  }
  if (operatorApp) {
    if (operatorApp.questionListRefresh === requestRefresh) {
      operatorApp.questionListRefresh = null;
    }
    operatorApp.dom?.cardsContainer?.removeEventListener("click", handleContainerClick);
  }
  document.removeEventListener("keydown", handleKeydown);
});
</script>
