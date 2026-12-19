<!-- QuestionList.vue: テロップ操作パネルの質問の一覧。出す質問・選択・ディスプレイに出ている質問は src/operator/question-list.js が状態から求める -->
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
    :is-live="isLiveQuestion(card.question, liveReference)"
    :is-loading="loadingUids.has(card.uid)"
    :should-flash="state.flashUid === card.uid"
    :checked="state.checkedUids.has(card.uid)"
    @click="actions.select"
    @check="actions.check"
  />
</template>

<script setup>
import { computed } from "vue";
import QuestionCard from "./QuestionCard.vue";
import { isLiveQuestion } from "../lib/question-list-model.js";
import { questionListState as state, buildQuestionCards, useQuestionListActions } from "../operator/question-list-state.js";
import { visibleQuestions, listFilter, selectedQuestion, liveReference, loadingUids } from "../operator/question-list.js";

const actions = useQuestionListActions();
const cards = computed(() => buildQuestionCards(visibleQuestions.value, listFilter.value.genre));
const selectedUid = computed(() => (selectedQuestion.value ? String(selectedQuestion.value.UID) : ""));
</script>
