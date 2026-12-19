<!-- TelopBand.vue: テロップ操作パネルの帯（送出の状況・ジャンル・質問種別・CSV 出力） -->
<template>
  <div id="op-controls-panel" class="op-band" role="group" aria-label="送出の状況と絞り込み">
    <div class="status-bar" role="group" aria-label="送出状況">
      <div class="render-indicator" :class="{ 'is-stale': state.stale, 'is-updated': state.flash }" title="OnAir 状態">
        <span class="lamp" :class="state.lamp" aria-hidden="true"></span>
        <span class="lamp-label">{{ state.phase }}</span>
      </div>
      <div class="render-summary" :class="{ 'is-updated': state.flash }">
        <div class="render-line">
          <span class="label">オンエア:</span>
          <!-- 文字は display.js で整えてある（ルビの HTML、または escape 済みの文字） -->
          <span class="text-strong" v-html="state.titleHtml"></span>
        </div>
        <div class="text-soft" v-html="state.questionHtml"></div>
        <div class="text-meta">{{ state.updated }}</div>
      </div>
    </div>
    <div class="tab-group tab-group--genre">
      <span class="tab-group__label">ジャンル</span>
      <div class="genre-tabs" role="tablist" aria-label="ジャンル">
        <button
          v-for="tab in GENRE_TABS"
          :key="tab.value"
          class="genre-tab-button"
          :class="{ active: isGenreActive(tab.value) }"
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
      <div class="sub-tabs" role="tablist" aria-label="質問種別">
        <button
          v-for="tab in SUB_TABS"
          :key="tab.value"
          class="sub-tab-button"
          :class="{ active: state.subTab === tab.value }"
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

const actions = useTelopControlsActions();
// state.genre は「すべて」のとき ""
const isGenreActive = (value) => (value === GENRE_TABS[0].value ? state.genre === '' : state.genre === value);
</script>
