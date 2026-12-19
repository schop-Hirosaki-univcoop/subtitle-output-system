<!-- EventsWorkspace.vue: events の画面の本体（ステップ表示・サイドバー・パネル・チャット）と、モバイルのパネルの背景。テロップ操作の中身は、まだ別の Vue のアプリとして src/operator/mount.js がマウントする。開いているパネルとフローのボタンは、選んでいるもの（selection-state.js）から決める。中のマウント先は動かない要素なので、描き直してもその中身を消さない -->
<template>
  <!-- メインステージ: 左の進行ガイドと右のパネル群で業務フローを構成 -->
  <main id="events-main" class="flow-main">
    <!-- ステップ進捗: 現在の作業段階を視覚的に示す -->
    <section class="flow-stage" aria-live="polite">
      <!-- ステップ表示（Vue: src/components/events/FlowStepper.vue） -->
      <FlowStepper />
    </section>

    <div class="events-layout">
      <!-- モバイル用トグル: スマホ表示でのサイドバー/チャット切替 -->
      <div class="events-mobile-controls" aria-label="サイドメニューの開閉">
        <button
          id="events-sidebar-toggle"
          class="btn btn-ghost events-mobile-button"
          type="button"
          aria-controls="events-sidebar"
          :aria-expanded="layoutState.mobilePanel === 'sidebar' ? 'true' : 'false'"
          data-mobile-target="sidebar"
          @click="toggleMobilePanel('sidebar')"
        >
          <svg class="events-mobile-button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" />
          </svg>
          <span class="events-mobile-button__label">メニュー</span>
        </button>
        <button
          id="events-chat-toggle"
          class="btn btn-ghost events-mobile-button"
          type="button"
          aria-controls="events-chat"
          :aria-expanded="layoutState.mobilePanel === 'chat' ? 'true' : 'false'"
          :data-has-updates="mobileChatBadge.show ? 'true' : null"
          data-mobile-target="chat"
          @click="toggleMobilePanel('chat')"
        >
          <svg class="events-mobile-button__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7.17L4 19.17V5a1 1 0 0 1 1-1zm3 4v2h10V8H7zm0 4v2h6v-2H7z" />
          </svg>
          <span class="events-mobile-button__label">チャット</span>
          <span id="events-chat-badge" class="events-mobile-button__badge" aria-hidden="true" :hidden="!mobileChatBadge.show">{{ mobileChatBadge.text }}</span>
          <span id="events-chat-badge-text" class="visually-hidden" aria-live="polite">{{ mobileChatBadge.announce }}</span>
        </button>
      </div>

      <!-- サイドバー: イベントとツールの選択操作を集約 -->
      <aside id="events-sidebar" class="events-sidebar" v-bind="mobilePanelAttrs('sidebar')">
        <button
          type="button"
          class="events-mobile-close"
          aria-label="サイドメニューを閉じる"
          data-mobile-close="sidebar"
          @click="closeMobilePanel()"
        >
          <svg class="events-mobile-close__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6.7 5.3 5.3 6.7 10.6 12l-5.3 5.3 1.4 1.4L12 13.4l5.3 5.3 1.4-1.4L13.4 12l5.3-5.3-1.4-1.4L12 10.6z" />
          </svg>
        </button>
        <!-- 選択中のイベント・日程（Vue: src/components/events/SidebarSelection.vue） -->
        <SidebarSelection />

        <!-- バナーは ChannelBanner.vue（src/mount-channel-banner.js がマウントする） -->
        <div id="op-channel-banner-root" class="vue-contents"></div>
        <!-- ツールの一覧（Vue: src/components/events/SidebarTools.vue） -->
        <SidebarTools />
      </aside>
      <!-- 右ペイン: 各種管理モジュールの本体 -->
      <div id="flow-stage-panels" class="flow-panels" tabindex="0" role="region" aria-label="メインパネル">
        <!-- イベント一覧パネル: 運用前に対象イベントを確定させる -->
        <section class="module module--primary admin-module flow-card flow-card--events flow-stage-panel" aria-labelledby="events-title" data-panel="events" :hidden="activePanel !== 'events'">
        <EventsPanel />
        <div class="flow-navigation">
          <button class="btn btn-ghost btn-sm flow-nav-button flow-nav-button--prev" type="button" data-flow-nav-direction="prev" data-flow-nav-target="events" :disabled="!canUseFlowButton({ target: 'events', from: 'events', next: false })" @click="goToPanel('events', 'events')">前へ</button>
          <button class="btn btn-primary btn-sm flow-nav-button flow-nav-button--next" type="button" data-flow-nav-direction="next" data-flow-nav-target="schedules" :disabled="!canUseFlowButton({ target: 'schedules', from: 'events', next: true })" @click="goToPanel('schedules', 'events')">確定</button>
        </div>
        </section>

        <!-- 日程パネル: イベント決定後に担当日程を選択・整合 -->
        <section class="module module--primary admin-module flow-card flow-card--schedules flow-stage-panel" aria-labelledby="schedule-admin-title" data-panel="schedules" :hidden="activePanel !== 'schedules'">
        <SchedulesPanel />
        <div class="flow-navigation">
          <button class="btn btn-ghost btn-sm flow-nav-button flow-nav-button--prev" type="button" data-flow-nav-direction="prev" data-flow-nav-target="events" :disabled="!canUseFlowButton({ target: 'events', from: 'schedules', next: false })" @click="goToPanel('events', 'schedules')">前へ</button>
          <button class="btn btn-primary btn-sm flow-nav-button flow-nav-button--next" type="button" data-flow-nav-direction="next" data-flow-nav-target="operator" :disabled="!canUseFlowButton({ target: 'operator', from: 'schedules', next: true })" @click="goToPanel('operator', 'schedules')">確定</button>
        </div>
        </section>

        <!-- GL管理パネル: 応募設定と班割りの整理を行う -->
        <section
          id="flow-panel-gl"
          class="module module--primary admin-module flow-card flow-card--tabs flow-tool-panel flow-stage-panel"
          data-panel="gl"
          aria-labelledby="flow-panel-gl-title"
          :hidden="activePanel !== 'gl'"
        >
          <div class="module-header">
            <div class="module-heading">
              <h2 id="flow-panel-gl-title">GLリストの管理</h2>
              <p class="module-description">
                選択したイベントのGL応募情報を確認し、募集設定や班割りステータスを更新できます。募集URLのコピー、募集期間の調整、学部学科や班リストの編集が可能です。
              </p>
            </div>
          </div>
          <div class="module-body">
            <div class="flow-pane flow-pane--primary gl-panel">
              <!-- 表示モードのタブ・募集設定・応募一覧 -->
              <GlPanel />
            </div>
          </div>
        </section>
        <section
          id="flow-panel-gl-faculties"
          class="module module--primary admin-module flow-card"
          data-panel="gl-faculties"
          aria-labelledby="flow-panel-gl-faculties-title"
          :hidden="activePanel !== 'gl-faculties'"
        >
          <div class="module-header">
            <div class="module-heading">
              <h2 id="flow-panel-gl-faculties-title">学部・学科設定</h2>
              <p class="module-description">
                GL応募フォームで共通利用する学部・学科の階層構造を編集します。イベントごとにコピーして活用できます。
              </p>
            </div>
          </div>
          <div class="module-body">
            <div class="flow-pane flow-pane--primary gl-panel">
              <FacultiesPanel />
            </div>
          </div>
        </section>
        <!-- テロップ操作ツール: 本番テロップの送出面を iframe で統合 -->
        <section id="flow-panel-operator" class="flow-tool-panel flow-stage-panel" data-panel="operator" aria-labelledby="flow-panel-operator-title" :hidden="activePanel !== 'operator'">
              <h2 id="flow-panel-operator-title" class="visually-hidden">テロップ操作</h2>
              <div id="operator-tool" class="embedded-tool" data-tool="operator">
                <div class="embedded-tool__surface operator-embedded" data-operator-embed>
                  <div id="op-loading-overlay" class="loading-overlay" aria-live="polite" hidden>
                    <div class="loading-backdrop"></div>
                    <div class="loading-panel" role="status" aria-label="読み込み中">
                      <div class="spinner" aria-hidden="true"></div>
                      <div class="loading-text"><span id="op-loading-text">初期化中…</span></div>
                      <div class="loading-sub">数秒かかる場合があります</div>
                    </div>
                  </div>

                  <main id="op-main-container" class="layout-grid" hidden>
                    <!-- 質問の一覧：上に送出の状況と絞り込みの帯・右サイドテロップ、下に選んだ質問の操作。一覧の幅をできるだけ広く取る -->
                    <section class="module module--primary" id="op-questions-panel" aria-labelledby="op-questions-title">
                      <div class="module-header">
                        <div class="module-heading">
                          <h1 id="op-questions-title">テロップ操作パネル</h1>
                          <p class="module-description">質問を選択・送出できます。</p>
                        </div>
                        <!-- 全選択は一覧に対する操作なので、一覧の側に置く -->
                        <div class="module-actions">
                          <!-- Vue: TelopSelectAll.vue -->
                          <div id="op-telop-select-all-root" class="vue-contents"></div>
                        </div>
                      </div>
                      <!-- 帯：送出の状況・ジャンル・質問種別・CSV 出力（Vue: TelopBand.vue） -->
                      <div id="op-telop-band-root" class="vue-contents"></div>
                      <!-- 右サイドテロップ：日程ごとの設定。本番中はほとんど触らないので、表示中の文言の1行にたたんでおく -->
                      <section id="side-telop-panel" class="module module--secondary side-telop-panel" aria-labelledby="side-telop-title" tabindex="0" role="region" aria-label="右サイドテロップ操作">
                        <!-- Vue: SideTelopPanel.vue -->
                        <div id="side-telop-root" class="vue-contents"></div>
                      </section>
                      <div class="module-body" id="op-questions-content">
                        <div class="cards-scroll">
                          <div id="op-questions-cards" class="cards-list" aria-live="polite"></div>
                        </div>
                      </div>
                      <!-- 選んだ質問の操作（送出・送出クリア・未回答へ戻す・原稿修正）は、一覧の下に置く（Vue: TelopActionBar.vue） -->
                      <div id="op-telop-actions-root" class="vue-contents"></div>
                    </section>
                  </main>

                  <BaseDialog id="op-edit-dialog" labelledby="op-edit-dialog-title">
                    <div class="modal-header">
                      <h2 id="op-edit-dialog-title">質問原稿の編集</h2>
                    </div>
                    <div class="modal-body">
                      <div class="modal-field">
                        <label for="op-edit-textarea">質問内容</label>
                        <textarea id="op-edit-textarea" class="input" rows="8" data-autofocus></textarea>
                      </div>
                      <p class="modal-helper">送出前に内容を整えてください。更新するとディスプレイにも即座に反映されます。</p>
                    </div>
                    <div class="modal-footer">
                      <button type="button" class="btn btn-ghost" id="op-edit-cancel-button">キャンセル</button>
                      <button type="button" class="btn btn-primary" id="op-edit-save-button">更新</button>
                    </div>
                  </BaseDialog>

                  <!-- 中身は ConfirmDialogContent.vue（src/mount-confirm-dialog.js がマウントする） -->
                  <BaseDialog id="op-confirm-dialog" labelledby="op-confirm-dialog-title" panel-id="op-confirm-dialog-root">
                  </BaseDialog>

                </div>
              </div>
        </section>
        <!-- ルビ辞書ツール: テロップ読み上げ用の変換データを編集 -->
        <section id="op-dictionary-panel" class="module module--secondary flow-tool-panel flow-stage-panel" data-panel="dictionary" aria-labelledby="op-dictionary-title" :hidden="activePanel !== 'dictionary'">
              <div class="module-header">
                <div class="module-heading">
                  <h2 id="op-dictionary-title">ルビ辞書管理</h2>
                  <p class="module-description">登録語句の追加や更新が即座にディスプレイへ反映されます。</p>
                </div>
                <div class="module-actions">
                  <button id="op-dictionary-open-add-button" class="btn btn-primary btn-sm" type="button">語句を追加</button>
                  <button id="op-fetch-dictionary-button" class="btn btn-ghost btn-sm" type="button">再読み込み</button>
                </div>
              </div>
              <div class="module-body tool-body">
                <!-- 全選択・語数・語句の一覧は Vue（DictionaryList.vue） -->
                <div id="op-dictionary-list-root" class="vue-contents"></div>
                <!-- 読み込み中の表示と、追加・編集・削除の確認のダイアログは Vue（DictionaryDialogs.vue） -->
                <div id="op-dictionary-dialogs-root" class="vue-contents"></div>
              </div>
              <!-- 一覧の下の操作は Vue（DictionaryActionBar.vue） -->
              <div id="op-dictionary-action-root" class="vue-contents"></div>
        </section>
        <!-- Pick Up Question: オンエア中の質問選出ワークスペース -->
        <section id="op-pickup-panel" class="module module--secondary flow-tool-panel flow-stage-panel" data-panel="pickup" aria-labelledby="op-pickup-title" :hidden="activePanel !== 'pickup'">
          <div class="module-header">
            <div class="module-heading">
              <h2 id="op-pickup-title">Pick Up Question 管理</h2>
              <p class="module-description">Pick Up Question の候補を追加・編集し、ジャンルを整理できます。</p>
            </div>
            <div class="module-actions">
              <button id="op-pickup-open-add-button" class="btn btn-primary btn-sm" type="button">質問を追加</button>
              <button id="op-pickup-refresh-button" class="btn btn-ghost btn-sm" type="button">再読み込み</button>
            </div>
          </div>
          <div class="module-body tool-body">
            <!-- 読み込み中の表示・知らせ・ジャンルのタブは Vue（PickupFilters.vue） -->
            <div id="op-pickup-filters-root" class="vue-contents"></div>
            <div class="cards-scroll">
              <!-- 一覧は Vue（PickupList.vue） -->
              <div id="op-pickup-list-root" class="vue-contents"></div>
            </div>
            <!-- 編集と削除の確認のダイアログは Vue（PickupDialogs.vue） -->
            <div id="op-pickup-dialogs-root" class="vue-contents"></div>
          </div>
          <!-- 一覧の下の操作は Vue（PickupActionBar.vue） -->
          <div id="op-pickup-action-root" class="vue-contents"></div>
        </section>
        <!-- 操作ログ: 問題切り分け時に参照するトレースビュー -->
        <section id="op-logs-panel" class="module module--secondary flow-tool-panel flow-stage-panel" data-panel="logs" aria-labelledby="op-logs-title" :hidden="activePanel !== 'logs'">
          <!-- Vue: LogsPanel.vue -->
        </section>
      </div>
      <aside id="events-chat" class="events-chat" aria-label="オペレーターチャット" v-bind="mobilePanelAttrs('chat')" :data-has-updates="chatUnreadCount > 0 ? '' : null" @pointerdown="handleChatInteraction" @focusin="handleChatInteraction">
        <button
          type="button"
          class="events-mobile-close"
          aria-label="チャットを閉じる"
          data-mobile-close="chat"
          @click="closeMobilePanel()"
        >
          <svg class="events-mobile-close__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6.7 5.3 5.3 6.7 10.6 12l-5.3 5.3 1.4 1.4L12 13.4l5.3 5.3 1.4-1.4L13.4 12l5.3-5.3-1.4-1.4L12 10.6z" />
          </svg>
        </button>
        <section id="flow-chat-panel" class="chat-panel" aria-labelledby="flow-chat-title">
          <ChatPanel />
        </section>
      </aside>
    </div>
  </main>
  <div
    id="events-mobile-overlay"
    class="events-mobile-overlay"
    data-mobile-overlay
    :hidden="!layoutState.mobilePanel"
    @click.self="closeMobilePanel()"
  >
    <div class="events-mobile-overlay__backdrop" data-mobile-overlay-dismiss aria-hidden="true" @click="closeMobilePanel()"></div>
  </div>
</template>

<script setup>
import EventsPanel from "../EventsPanel.vue";
import FlowStepper from "../FlowStepper.vue";
import SidebarSelection from "../SidebarSelection.vue";
import SidebarTools from "../SidebarTools.vue";
import SchedulesPanel from "../SchedulesPanel.vue";
import GlPanel from "../GlPanel.vue";
import FacultiesPanel from "../FacultiesPanel.vue";
import ChatPanel from "../ChatPanel.vue";
import { layoutState, mobilePanelAttrs, mobileChatBadge } from "../../../events/layout-state.js";
import { toggleMobilePanel, closeMobilePanel } from "../../../events/layout.js";
import { chatUnreadCount, handleChatInteraction } from "../../../events/chat.js";
import { activePanel, canUseFlowButton } from "../../../events/selection-state.js";
import { goToPanel } from "../../../events/flow.js";
import BaseDialog from "../../BaseDialog.vue";
</script>
