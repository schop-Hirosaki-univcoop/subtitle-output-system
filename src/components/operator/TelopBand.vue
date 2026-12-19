<!-- TelopBand.vue: テロップ操作パネルの帯（送出の状況・ジャンル・質問種別・CSV 出力） -->
<template>
  <div id="op-controls-panel" class="op-band" role="group" aria-label="送出の状況と絞り込み">
    <div class="status-bar" role="group" aria-label="送出状況">
      <div class="render-indicator" :class="{ 'is-stale': band.stale, 'is-updated': state.flash }" title="OnAir 状態">
        <span class="lamp" :class="band.lamp" aria-hidden="true"></span>
        <span class="lamp-label">{{ band.phase }}</span>
      </div>
      <div class="render-summary" :class="{ 'is-updated': state.flash }">
        <div class="render-line">
          <span class="label">オンエア:</span>
          <!-- 文字は telop-view.js の telopBand で整えてある（ルビの HTML、または escape 済みの文字） -->
          <span class="text-strong" v-html="band.titleHtml"></span>
        </div>
        <div class="text-soft" v-html="band.questionHtml"></div>
        <div class="text-meta">{{ band.updated }}</div>
      </div>
    </div>
    <div class="tab-group tab-group--genre">
      <span class="tab-group__label">ジャンル</span>
      <div class="chip-tabs" role="tablist" aria-label="ジャンル">
        <button
          v-for="tab in GENRE_TABS"
          :key="tab.value"
          class="chip-tab"
          type="button"
          role="tab"
          :aria-selected="isGenreActive(tab.value) ? 'true' : 'false'"
          @click="actions.switchGenre(tab.value)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>
    <div class="tab-group tab-group--sub">
      <span class="tab-group__label">質問種別</span>
      <div class="chip-tabs" role="tablist" aria-label="質問種別">
        <button
          v-for="tab in SUB_TABS"
          :key="tab.value"
          class="chip-tab"
          type="button"
          role="tab"
          :aria-selected="state.subTab === tab.value ? 'true' : 'false'"
          @click="actions.switchSubTab(tab.value)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>
    <details class="op-band__more">
      <summary class="btn btn-ghost btn-sm">CSV 出力</summary>
      <div class="op-band__menu">
        <label for="op-export-scope">出力範囲</label>
        <select id="op-export-scope" v-model="state.exportScope" class="input">
          <option value="schedule">テロップ操作の日程</option>
          <option value="event">イベント全日程</option>
        </select>
        <button class="btn btn-ghost btn-sm" type="button" @click="actions.exportUnanswered()">未回答CSV</button>
        <button class="btn btn-ghost btn-sm" type="button" @click="actions.exportAnswered()">回答済CSV</button>
      </div>
    </details>
  </div>
</template>

<script setup>
import { telopControlsState as state, useTelopControlsActions, GENRE_TABS, SUB_TABS } from '../../operator/telop-controls-state.js';
import { telopBand as band } from '../../operator/telop-view.js';

const actions = useTelopControlsActions();
// state.genre は「すべて」のとき ""
const isGenreActive = (value) => (value === GENRE_TABS[0].value ? state.genre === '' : state.genre === value);
</script>

<style scoped>
.tab-group{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  background:var(--color-surface);
  border:0.0625rem solid var(--color-border);
}
.tab-group__label{
  font-size:0.75rem;
  letter-spacing:0.0625em;
  text-transform:uppercase;
  font-weight:700;
  color:var(--muted);
}
.status-bar{
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  gap:var(--space-item);
  color:var(--muted);
  font-size:0.75rem;
  flex:0 1 32rem;
  min-width:8rem;
}
.render-indicator{ display:flex; align-items:center; gap:var(--space-inner); }
.lamp-label{ font: 1rem/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color:#6b7a8c; letter-spacing:0.0625em; }
.render-indicator.is-stale{ filter:saturate(.6); opacity:.85; }
.render-summary{ display:flex; flex-direction:column; gap:var(--space-inner); min-inline-size:0; flex:1 1 auto; }
.render-line{ display:flex; align-items:baseline; gap:var(--space-related); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.render-summary .text-strong{ font-weight:700; letter-spacing:0.0078125em; max-inline-size:64rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.render-summary .text-soft{ color:#c6d1e3; opacity:.9; max-inline-size:64rem; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.render-summary .text-meta{ color:#9fb3c8; font-size:0.75rem; }
.render-summary.is-updated{ animation: renderFlash .8s ease; }
@media (max-width: 64em) {
  .status-bar{
      flex:1 1 100%;
      justify-content:flex-start;
    }
}
.op-band{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related) var(--space-item);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid var(--color-border);
  background:var(--color-surface);
}
.op-band .status-bar{
  flex:1 1 32rem;
  min-width:8rem;
  gap:var(--space-related);
}
.op-band .render-summary{
  flex-direction:row;
  flex-wrap:wrap;
  align-items:baseline;
  column-gap:var(--space-related);
}
.op-band .render-summary .text-soft{ -webkit-line-clamp:1; flex:1 1 8rem; min-width:0; }
.op-band .tab-group{
  flex-direction:row;
  align-items:center;
  flex-wrap:wrap;
  padding:0;
  border:0;
  background:none;
}
.op-band__more{
  margin-left:auto;
  position:relative;
}
.op-band__menu{
  position:absolute;
  inset-inline-end:0;
  inset-block-start:100%;
  margin-block-start:var(--space-inner);
  z-index:5;
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:var(--space-related);
  min-inline-size:16rem;
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid var(--color-border);
  background:var(--color-surface-raised);
  box-shadow:var(--shadow-dialog);
  font-size:0.75rem;
}
</style>
