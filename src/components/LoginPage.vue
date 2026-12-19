<template>
  <section class="module module--primary" aria-labelledby="login-title">
    <div class="module-header">
      <div class="module-heading">
        <h1 id="login-title">イベントコントロールセンターへログイン</h1>
        <p class="module-description">
          イベントや日程の管理、テロップ操作ツールの利用には管理用 Google
          アカウントでのサインインが必要です。
        </p>
      </div>
    </div>
    <div class="module-body">
      <!-- 認証ボタン群: 最低限の文言とエラーハンドリング領域 -->
      <div class="login-panel">
        <p class="login-lead">
          ログインするとイベント・日程の管理や GL リスト、テロップ操作ツールへ進むことができます。
        </p>
        <button
          id="login-button"
          class="btn btn-primary"
          :class="{ 'is-busy': isBusy }"
          type="button"
          :disabled="isBusy"
          :aria-describedby="errorMessage ? 'login-error' : undefined"
          :aria-busy="isBusy"
          :aria-disabled="isBusy"
          @click="login"
        >
          {{ buttonLabel }} <kbd>L</kbd>
        </button>
        <div class="login-status">
          <p class="login-status__title">ログイン処理の進捗</p>
          <ol id="login-status-list" class="login-status__list">
            <li
              v-for="step in statusSteps"
              :key="step.step"
              class="login-status__item"
              :class="{
                'is-active': step.state === 'active',
                'is-complete': step.state === 'complete',
                'is-error': step.state === 'error',
              }"
              :data-step="step.step"
              :data-state="step.state"
            >
              <span class="login-status__icon" aria-hidden="true">{{
                step.icon
              }}</span>
              <span class="login-status__label">{{ step.label }}</span>
            </li>
          </ol>
          <p
            id="login-status-detail"
            class="login-status__detail"
            :class="{ 'is-error': statusDetailIsError }"
            role="status"
            aria-live="polite"
          >
            {{ statusDetail }}
          </p>
        </div>
        <p
          v-if="errorMessage"
          id="login-error"
          class="form-error"
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
        >
          {{ errorMessage }}
        </p>
      </div>
    </div>
  </section>
</template>

<script setup>
// ログインの流れ（Firebase・プリフライト・移動・L キー）は useLoginFlow、進み具合の決め方は src/login/login-steps.js
import { useLoginFlow } from "../composables/useLoginFlow.js";

const { isBusy, errorMessage, buttonLabel, statusSteps, statusDetail, statusDetailIsError, login } = useLoginFlow();
</script>
