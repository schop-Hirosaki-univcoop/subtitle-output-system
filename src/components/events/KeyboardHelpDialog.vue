<!-- KeyboardHelpDialog.vue: キーボード操作の一覧（? かヘッダーの「キーボード操作」で開く）。開閉は dialog-state.js（managed） -->
<template>
  <BaseDialog id="keyboard-help-dialog" managed labelledby="keyboard-help-dialog-title" panel-class="kbd-help" @dismiss="close">
    <div class="modal-header">
      <h2 id="keyboard-help-dialog-title">キーボード操作</h2>
    </div>
    <div class="modal-body kbd-help__body">
      <p class="modal-helper">入力欄に入力している間は、1文字のキーの操作は効きません。</p>
      <section class="kbd-help__section" aria-labelledby="kbd-help-panels">
        <h3 id="kbd-help-panels" class="kbd-help__title">パネルを開く</h3>
        <dl class="kbd-help__list kbd-help__list--panels">
          <div v-for="row in panelRows" :key="row.key" class="kbd-help__row">
            <dt><kbd>{{ row.key }}</kbd></dt>
            <dd>{{ row.label }}</dd>
          </div>
        </dl>
      </section>
      <section
        v-for="section in sections"
        :key="section.id"
        class="kbd-help__section"
        :class="{ 'is-current': section.current }"
        :aria-labelledby="`kbd-help-${section.id}`"
      >
        <h3 :id="`kbd-help-${section.id}`" class="kbd-help__title">
          {{ section.title }}<span v-if="section.current" class="entity-badge entity-badge--active">開いているパネル</span>
        </h3>
        <dl class="kbd-help__list">
          <div v-for="row in section.rows" :key="row.text" class="kbd-help__row">
            <dt>
              <template v-for="(combo, comboIndex) in row.keys" :key="comboIndex">
                <span v-if="comboIndex > 0" class="kbd-separator">・</span>
                <template v-for="(key, keyIndex) in combo" :key="keyIndex">
                  <span v-if="keyIndex > 0" class="kbd-separator">+</span>
                  <template v-for="(alt, altIndex) in splitAlternatives(key)" :key="altIndex">
                    <span v-if="altIndex > 0" class="kbd-separator">/</span>
                    <span v-if="alt === 'クリック'">クリック</span>
                    <kbd v-else>{{ alt }}</kbd>
                  </template>
                </template>
              </template>
            </dt>
            <dd>{{ row.text }}</dd>
          </div>
        </dl>
      </section>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-ghost" data-autofocus @click="close">閉じる <kbd>N</kbd></button>
    </div>
  </BaseDialog>
</template>

<script setup>
import BaseDialog from "../BaseDialog.vue";
import { computed } from 'vue';
import { shellState } from '../../events/shell-state.js';
import { closeDialog } from '../../events/dialog-state.js';
import { keyboardHelpSections, panelShortcutRows, splitAlternatives } from '../../events/keyboard-shortcuts.js';

const panelRows = panelShortcutRows();
const sections = computed(() => keyboardHelpSections(shellState.activePanel));
const close = () => closeDialog('keyboard-help-dialog');
</script>

<style scoped>
.kbd-help__body{
  overflow:auto;
  display:grid;
  grid-template-columns:repeat(auto-fit, minmax(16rem, 1fr));
  align-items:start;
  gap:var(--space-item);
}
.kbd-help__section{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  padding:var(--padding-control);
  border-radius:var(--radius-control);
  border:0.0625rem solid var(--color-border);
  background:var(--color-surface);
}
.kbd-help__section.is-current{
  border-color:var(--color-standby);
}
.kbd-help__title{
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  gap:var(--space-related);
  margin:0;
  font-size:0.875rem;
  font-weight:700;
  color:var(--color-text);
}
.kbd-help__list{
  display:flex;
  flex-direction:column;
  gap:var(--space-inner);
  margin:0;
}
.kbd-help__list--panels{
  display:grid;
  grid-template-columns:repeat(2, minmax(0, 1fr));
}
.kbd-help__row{
  display:flex;
  align-items:baseline;
  gap:var(--space-related);
  font-size:0.75rem;
}
</style>
