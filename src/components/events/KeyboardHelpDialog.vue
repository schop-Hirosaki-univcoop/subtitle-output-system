<!-- KeyboardHelpDialog.vue: キーボード操作の一覧（? かヘッダーの「キーボード操作」で開く）。開閉は EventAdminApp の openDialog・closeDialog -->
<template>
  <div
    id="keyboard-help-dialog"
    ref="dialog"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="keyboard-help-dialog-title"
    hidden
  >
    <div class="modal-backdrop" data-dialog-dismiss="true"></div>
    <div class="modal-panel kbd-help">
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
        <button type="button" class="btn btn-ghost" data-dialog-dismiss="true" data-autofocus>閉じる <kbd>N</kbd></button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { shellState } from '../../events/shell-state.js';
import { useShellActions } from '../../events/shell-actions.js';
import { keyboardHelpSections, panelShortcutRows, splitAlternatives } from '../../events/keyboard-shortcuts.js';

const actions = useShellActions();
const dialog = ref(null);
const panelRows = panelShortcutRows();
const sections = computed(() => keyboardHelpSections(shellState.activePanel));

onMounted(() => {
  if (dialog.value) actions.registerKeyboardHelp(dialog.value);
});
</script>
