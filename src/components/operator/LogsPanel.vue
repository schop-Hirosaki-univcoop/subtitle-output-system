<!-- LogsPanel.vue: 操作ログのパネルの中身（見出し・読み込み中・検索・ログの一覧）。
  外側の <section id="op-logs-panel"> は operator.html に置いたまま（パネルの切り替えが hidden で開閉する） -->
<template>
  <div class="module-header">
    <div class="module-heading">
      <h2 id="op-logs-title">操作ログ</h2>
      <p class="module-description">直近の操作履歴を確認し、異常を素早く検知できます。</p>
    </div>
    <div class="module-actions">
      <button class="btn btn-ghost btn-sm" type="button" @click="actions.refresh()">再読み込み</button>
    </div>
  </div>
  <div class="module-body tool-body logs-body">
    <div class="loading-overlay" aria-live="polite" :hidden="!state.loader.visible">
      <div class="loading-backdrop"></div>
      <div class="loading-panel" role="status" aria-label="読み込み中">
        <div class="spinner" aria-hidden="true"></div>
        <div class="loading-text"><span>{{ currentStep.message }}</span></div>
        <div class="loading-sub">数秒かかる場合があります</div>
        <ol class="loader-steps" aria-label="操作ログの初期化ステップ">
          <li
            v-for="(step, index) in LOGS_LOADER_STEPS"
            :key="step.label"
            :data-step="index"
            :class="{ current: index === state.loader.step, done: index < state.loader.step }"
          >
            {{ step.label }}
          </li>
        </ol>
      </div>
    </div>
    <div class="logs-toolbar">
      <input
        :value="state.query"
        class="input"
        type="search"
        placeholder="操作した人・操作・内容で検索"
        aria-label="操作ログを検索"
        @input="actions.search($event.target.value)"
      >
      <label class="chk"><input v-model="state.autoScroll" type="checkbox"> 自動スクロール</label>
    </div>
    <div id="op-logs-stream-view" ref="view">
      <div id="op-log-stream" ref="stream" class="log-stream">
        <div v-for="row in visibleRows" :key="row.id" class="log-line" :class="`lvl-${row.level}`">
          <!-- 間の空白は1つ（前の HTML と同じ）。改行を入れると Vue が空白を消すので、1行に書く -->
          <span class="ts">[{{ row.tsText }}]</span> <span class="badge level" :class="row.level">{{ row.level.toUpperCase() }}</span> <span class="badge user">@{{ row.User }}</span> <span class="badge action">{{ row.Action.toUpperCase() }}</span> <span class="details">{{ row.Details }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { logsState as state, useLogsActions, filterLogs, LOGS_LOADER_STEPS } from '../../operator/logs-state.js';

const actions = useLogsActions();
const view = ref(null);
const stream = ref(null);

const visibleRows = computed(() => filterLogs(state.rows, state.appliedQuery));
const currentStep = computed(() => LOGS_LOADER_STEPS[state.loader.step] || LOGS_LOADER_STEPS[0]);

// 新しいログが届いたら（自動スクロールのとき）、描いたあとでいちばん下へ。
// 画面の高さによって、スクロールするのが一覧か外枠かが変わるので、両方を下へ
watch(
  visibleRows,
  () => {
    if (!state.autoScroll) return;
    for (const element of [stream.value, view.value]) {
      if (element) element.scrollTop = element.scrollHeight;
    }
  },
  { flush: 'post' }
);
</script>
