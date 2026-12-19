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

<style scoped>
.log-stream::-webkit-scrollbar{
  width:0.5rem;
}
.log-stream::-webkit-scrollbar-track{
  background:rgba(10,16,26,.7);
  border-radius:64rem;
}
.log-stream::-webkit-scrollbar-thumb{
  background:linear-gradient(180deg, rgba(46,141,255,.5), rgba(30,200,255,.35));
  border-radius:64rem;
  border:0.125rem solid rgba(9,14,24,.9);
}
.log-stream::-webkit-scrollbar-thumb:hover{
  background:linear-gradient(180deg, rgba(46,141,255,.7), rgba(30,200,255,.5));
}
.logs-body{ overflow:hidden; }
.logs-body .log-stream{ flex:1 1 auto; }
#op-logs-panel .logs-toolbar{
  display:flex;
  flex-wrap:wrap;
  align-items:flex-end;
}
.logs-toolbar{ display:flex; gap:var(--space-related); align-items:center; flex-wrap:wrap; }
#op-logs-panel #op-logs-stream-view{
  flex:1 1 auto;
  min-height:0;
  overflow:auto;
}
#op-logs-panel #op-log-stream{
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(78,122,188,.28);
  background:rgba(8,14,26,.74);
  padding:var(--padding-surface);
  box-shadow:inset 0 0 0 0.0625rem rgba(255,255,255,.02);
}
.log-stream{
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background:linear-gradient(180deg, rgba(12,24,44,.82), rgba(8,18,32,.78));
  color:#eaeef8;
  border-radius:var(--radius-surface);
  padding:var(--padding-surface);
  min-height:16rem;
  height:100%;
  overflow:auto;
  border:0.0625rem solid rgba(86,134,204,.32);
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.03);
}
.log-line{ white-space:pre-wrap; line-height:1.5; padding:var(--padding-control); border-bottom:0.0625rem solid rgba(255,255,255,.06); }
.log-line:last-child{ border-bottom:none; }
.log-line.lvl-info{    border-left:0.25rem solid #64748b; }
.log-line.lvl-success{ border-left:0.25rem solid #14b8a6; }
.log-line.lvl-warn{    border-left:0.25rem solid #a78bfa; }
.log-line.lvl-error{   border-left:0.25rem solid #ef4444; background:rgba(239,68,68,.05); }
.log-line.lvl-debug{   border-left:0.25rem solid #94a3b8; opacity:.95; }
#op-logs-panel .logs-toolbar{
  gap:var(--space-related);
}
#op-logs-panel #op-logs-stream-view{
  padding:0;
  border:none;
  border-radius:0;
  background:none;
  box-shadow:none;
}
</style>
