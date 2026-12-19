<!-- QuestionList.vue: テロップ操作パネルの質問の一覧。中身は question-list-controller.js が questionListState に入れる -->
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
    :is-selected="state.selectedUid === card.uid"
    :is-live="isLiveQuestion(card.question, state.live)"
    :is-loading="state.loadingUids.has(card.uid)"
    :should-flash="state.flashUid === card.uid"
    :checked="state.checkedUids.has(card.uid)"
    @click="actions.select"
    @check="actions.check"
  />
</template>

<script setup>
import { computed } from "vue";
import QuestionCard from "./QuestionCard.vue";
import { isLiveQuestion } from "../../scripts/operator/question-list-model.js";
import {
  questionListState as state,
  visibleQuestions,
  buildQuestionCards,
  useQuestionListActions
} from "../operator/question-list-state.js";

const actions = useQuestionListActions();
const cards = computed(() => buildQuestionCards(visibleQuestions(state), state.filter.genre));
</script>
