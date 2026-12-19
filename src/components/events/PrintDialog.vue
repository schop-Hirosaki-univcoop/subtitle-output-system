<!-- PrintDialog.vue: 印刷のプレビューのダイアログ（イベントの一覧・GL のシフト表・スタッフ印刷）。
  設定のフォームは print-state.js の form、プレビューと印刷は src/events/print.js（iframe へ描くのは src/events/print-preview.js） -->
<template>
  <BaseDialog id="print-dialog" managed persistent labelledby="print-dialog-title" variant="fullscreen" panel-class="modal-panel--print modal-panel--fullscreen">
    <div class="modal-header print-modal__header">
      <div class="print-modal__headline">
        <h2 id="print-dialog-title">印刷</h2>
        <p id="print-preview-meta" class="print-preview__meta"></p>
      </div>
      <div class="print-preview__actions">
        <button id="print-preview-print" class="btn btn-primary btn-sm" type="button" disabled @click="printFromPreview()">印刷</button>
        <button id="print-preview-close" class="btn btn-ghost btn-sm" type="button" @click="closePrint()">閉じる</button>
      </div>
    </div>
    <div class="modal-body print-modal__body">
      <div id="print-preview" class="print-preview print-preview--immersive">
        <div class="print-preview__body">
          <div class="print-preview__panel">
            <div class="print-preview__frame">
              <iframe
                id="print-preview-frame"
                title="印刷プレビュー"
                referrerpolicy="no-referrer"
              ></iframe>
            </div>
            <div
              id="print-preview-note"
              class="print-preview__note"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              印刷設定を選ぶとここに最新のプレビューが表示されます。
            </div>
          </div>
          <div class="print-preview__settings" aria-labelledby="print-settings-title">
            <form id="print-settings-form" class="print-settings-form" @change="refreshPrintPreview({ quiet: true })" @submit.prevent="refreshPrintPreview()">
              <div class="print-settings-form__header">
                <h3 id="print-settings-title" class="print-settings-form__title">印刷設定</h3>
                <p class="print-settings-form__helper">用紙やヘッダー/フッターを整えてから印刷してください。</p>
              </div>
              <div class="print-settings-form__fields">
                <div class="modal-field">
                  <label for="print-paper-size">用紙サイズ</label>
                  <select id="print-paper-size" v-model="form.paperSize" name="print-paper-size" class="input" data-autofocus>
                    <option value="Letter">Letter (21.6cm × 27.9cm)</option>
                    <option value="Tabloid">Tabloid (27.9cm × 43.2cm)</option>
                    <option value="Legal">Legal (21.6cm × 35.6cm)</option>
                    <option value="Statement">Statement (14.0cm × 21.6cm)</option>
                    <option value="Executive">Executive (18.4cm × 26.7cm)</option>
                    <option value="Folio">Folio (21.6cm × 33.0cm)</option>
                    <option value="A3">A3 (29.7cm × 42.0cm)</option>
                    <option value="A4">A4 (21.0cm × 29.7cm)</option>
                    <option value="A5">A5 (14.8cm × 21.0cm)</option>
                    <option value="B4">B4 (25.0cm × 35.3cm)</option>
                    <option value="B5">B5 (17.6cm × 25.0cm)</option>
                    <option value="Custom">カスタムサイズ</option>
                  </select>
                </div>
                <div id="print-custom-size" class="modal-field print-settings__custom">
                  <div class="print-settings__custom-inputs">
                    <label class="print-settings__custom-field" for="print-custom-width">
                      <span class="print-settings__custom-field-label">幅</span>
                      <div class="print-settings__custom-control">
                        <input
                          id="print-custom-width" v-model="form.customWidth"
                          name="print-custom-width"
                          class="input input--dense"
                          type="number"
                          min="10"
                          max="2000"
                          step="1"
                          inputmode="decimal"
                        >
                        <span class="print-settings__custom-suffix" aria-hidden="true">mm</span>
                      </div>
                    </label>
                    <span class="print-settings__custom-separator" aria-hidden="true">×</span>
                    <label class="print-settings__custom-field" for="print-custom-height">
                      <span class="print-settings__custom-field-label">高さ</span>
                      <div class="print-settings__custom-control">
                        <input
                          id="print-custom-height" v-model="form.customHeight"
                          name="print-custom-height"
                          class="input input--dense"
                          type="number"
                          min="10"
                          max="2000"
                          step="1"
                          inputmode="decimal"
                        >
                        <span class="print-settings__custom-suffix" aria-hidden="true">mm</span>
                      </div>
                    </label>
                  </div>
                  <p class="modal-helper">用紙の縦横は「ページの向き」に合わせて自動で入れ替わります。</p>
                </div>
                <div class="modal-field">
                  <label for="print-orientation">ページの向き</label>
                  <select id="print-orientation" v-model="form.orientation" name="print-orientation" class="input">
                    <option value="portrait">縦</option>
                    <option value="landscape">横</option>
                  </select>
                </div>
                <div class="modal-field">
                  <label for="print-margin">余白</label>
                  <select id="print-margin" v-model="form.margin" name="print-margin" class="input">
                    <option value="5mm">せまめ (5mm)</option>
                    <option value="10mm">ふつう (10mm)</option>
                    <option value="15mm">ひろめ (15mm)</option>
                  </select>
                </div>
                <fieldset class="modal-field">
                  <legend class="modal-label">ヘッダー</legend>
                  <label class="chk">
                    <input id="print-show-header" v-model="form.showHeader" name="print-show-header" type="checkbox">
                    <span>ヘッダー (タイトルとメタ情報) を表示する</span>
                  </label>
                  <label class="chk">
                    <input id="print-repeat-header" v-model="form.repeatHeader" :disabled="!form.showHeader" name="print-repeat-header" type="checkbox">
                    <span>複数ページの先頭にヘッダーを繰り返す</span>
                  </label>
                </fieldset>
                <fieldset class="modal-field">
                  <legend class="modal-label">フッター</legend>
                  <label class="chk">
                    <input id="print-show-page-number" v-model="form.showPageNumbers" name="print-show-page-number" type="checkbox">
                    <span>ページ番号を表示する</span>
                  </label>
                  <label class="chk">
                    <input id="print-show-date" v-model="form.showDate" name="print-show-date" type="checkbox">
                    <span>現在の日付を表示する</span>
                  </label>
                  <label class="chk">
                    <input id="print-show-time" v-model="form.showTime" name="print-show-time" type="checkbox">
                    <span>現在の時刻を表示する</span>
                  </label>
                </fieldset>
                <fieldset class="modal-field">
                  <legend class="modal-label">参加者の連絡先</legend>
                  <label class="chk">
                    <input id="print-show-phone" v-model="form.showPhone" name="print-show-phone" type="checkbox">
                    <span>電話番号を表示する</span>
                  </label>
                  <label class="chk">
                    <input id="print-show-email" v-model="form.showEmail" name="print-show-email" type="checkbox">
                    <span>メールアドレスを表示する</span>
                  </label>
                </fieldset>
              </div>
              <div class="print-settings-form__footer">
                <button type="submit" class="btn btn-primary btn-sm">プレビュー更新</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup>
import BaseDialog from "../BaseDialog.vue";
import { printState } from "../../events/print-state.js";
import { refreshPrintPreview, printFromPreview, closePrint } from "../../events/print.js";

const form = printState.form;
</script>

<style scoped>
.print-preview--immersive{
  flex:1 1 auto;
  min-height:0;
}
.print-preview__meta{
  margin:0;
  color:var(--muted);
  font-size:0.75rem;
}
.print-preview__meta:empty{ display:none; }
.print-preview__actions{
  display:flex;
  align-items:center;
  gap:var(--space-related);
}
.print-preview__body{
  display:flex;
  gap:var(--space-item);
  align-items:stretch;
  flex:1 1 auto;
  min-height:0;
}
.print-preview__panel{
  flex:1 1 60%;
  min-width:0;
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  min-height:0;
}
.print-preview__frame{
  flex:1 1 auto;
  min-height:16rem;
  height:100%;
  background:rgba(6,10,20,.8);
  border-radius:0; /* padding がない（中身が端に接する）ので角丸なし */
  border:0.0625rem solid rgba(68,100,160,.45);
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.02);
  overflow:hidden;
}
.print-preview--fallback .print-preview__frame{ display:none; }
.print-preview__note{
  flex:0 0 auto;
  align-self:stretch;
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem dashed rgba(108,132,168,.65);
  background:rgba(16,24,40,.75);
  color:var(--muted);
  font-size:0.75rem;
  line-height:1.55;
}
.print-preview--fallback .print-preview__note{ flex:1 1 auto; }
.print-preview__settings{
  flex:0 0 16rem;
  min-width:16rem;
  background:rgba(12,18,30,.85);
  border:0.0625rem solid rgba(80,124,194,.32);
  border-radius:var(--radius-surface);
  padding:var(--padding-surface);
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.04);
}
.print-settings-form{ display:flex; flex-direction:column; gap:var(--space-item); }
.print-settings-form__header{ display:flex; flex-direction:column; gap:var(--space-inner); }
.print-settings-form__title{ margin:0; font-size:0.75rem; color:#f0f6ff; }
.print-settings-form__helper{ margin:0; color:var(--muted); font-size:0.75rem; }
.print-settings-form__fields{ display:flex; flex-direction:column; gap:var(--space-related); }
.print-settings-form__footer{ display:flex; justify-content:flex-end; }
.print-settings__custom{ display:flex; flex-direction:column; gap:var(--space-related); }
.print-settings-form:not(:has(#print-paper-size option[value="Custom"]:checked)) .print-settings__custom{ display:none; }
.print-settings__custom-inputs{ display:flex; align-items:center; gap:var(--space-related); flex-wrap:wrap; }
.print-settings__custom-field{ display:flex; align-items:center; gap:var(--space-inner); }
.print-settings__custom-field-label{ font-weight:600; color:#e7f1ff; font-size:0.75rem; }
.print-settings__custom-control{ display:flex; align-items:center; gap:var(--space-inner); }
.print-settings__custom-suffix{ color:var(--muted); font-size:0.75rem; }
.print-settings__custom-separator{ color:var(--muted); font-size:0.75rem; }
.modal-panel--print{
  width:min(64rem, 96vw);
  max-height:90vh;
}
.modal-panel--fullscreen{
  padding:var(--padding-surface);
}
.modal-panel--fullscreen.modal-panel--print{
  padding:var(--padding-surface);
}
.print-modal__header{
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  flex-wrap:wrap;
  gap:var(--space-item);
}
.print-modal__headline{ display:flex; flex-direction:column; gap:var(--space-inner); }
.print-modal__headline .print-preview__meta{ margin:0; }
.print-modal__body{ display:flex; flex-direction:column; gap:var(--space-item); padding:0; flex:1 1 auto; min-height:0; }
</style>
