<!-- AppHeader.vue: events の画面の上の帯（ロゴ・ヘッダーの操作・ログイン中の人・ログアウト）。まだ中身の部品は、それぞれの場所に別の Vue のアプリとしてマウントされる（src/events/mount.js・src/operator/mount.js）。この部品は状態を持たず描き直さないので、その中身を消さない -->
<template>
  <header class="op-header">
    <div class="header-inner">
      <div class="brand-block" aria-label="管理フロー">
        <span class="brand-mark">TELoP OPS</span>
        <span class="brand-tagline">Broadcast Subtitle Console</span>
      </div>
      <div class="header-actions">
        <div class="header-controls">
          <!-- ヘッダーの操作（Vue: src/components/events/HeaderActions.vue） -->
          <div id="events-header-actions-root"></div>
        </div>
        <div class="header-meta">
          <div class="flow-user-info">
            <span id="flow-user-label" class="user-label flow-user-info__label" hidden></span>
            <div class="flow-user-info__footer">
              <div id="events-meta" class="hub-meta-note flow-user-info__meta" hidden></div>
              <button id="flow-logout-button" class="btn btn-ghost btn-sm flow-user-info__logout" type="button">ログアウト <kbd>L</kbd></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>
