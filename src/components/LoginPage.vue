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

<style scoped>
.login-panel{
  display:flex;
  flex-direction:column;
  gap:var(--space-item);
  align-items:center;
}
.login-lead{
  margin:0;
  color:var(--muted);
  line-height:1.65;
  font-size: 0.75rem;
}
.login-status{
  align-self:stretch;
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  width:100%;
  padding:var(--padding-surface);
  border-radius:var(--radius-surface);
  border:0.0625rem solid rgba(70,96,142,.48);
  background:linear-gradient(180deg, rgba(18,26,42,.78), rgba(12,18,32,.82));
  box-shadow:inset 0 0.0625rem 0 rgba(255,255,255,.03);
}
.login-status__title{
  margin:0;
  font-size:0.75rem;
  letter-spacing:0.015625em;
  font-weight:600;
  color:var(--txt);
}
.login-status__list{
  display:flex;
  flex-direction:column;
  gap:var(--space-related);
  margin:0;
  padding:0;
  list-style:none;
}
.login-status__item{
  display:flex;
  align-items:flex-start;
  gap:var(--space-inner);
  font-size:0.75rem;
  line-height:1.6;
  color:var(--muted);
  transition:color .2s ease;
}
.login-status__label{
  align-self: center;
  flex:1 1 auto;
}
.login-status__icon{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  width:2rem;
  height:2rem;
  border-radius:64rem;
  border:0.0625rem solid rgba(100,140,196,.5);
  background:rgba(20,30,48,.6);
  color:rgba(160,190,230,.85);
  font-size:0.875rem;
  line-height:1;
  flex-shrink:0;
  transition:all .2s ease;
}
.login-status__item.is-active .login-status__icon{
  border-color:var(--accent);
  background:rgba(30,200,255,.16);
  color:var(--accent);
  box-shadow:0 0 0 0.0625rem rgba(30,200,255,.18);
}
.login-status__item.is-complete .login-status__icon{
  border-color:var(--success);
  background:rgba(24,209,143,.18);
  color:var(--success);
  box-shadow:0 0 0 0.0625rem rgba(24,209,143,.18);
}
.login-status__item.is-error .login-status__icon{
  border-color:var(--danger);
  background:rgba(255,107,107,.22);
  color:var(--danger);
  box-shadow:0 0 0 0.0625rem rgba(255,107,107,.22);
}
.login-status__detail{
  margin:0;
  font-size:0.75rem;
  line-height:1.6;
  color:var(--muted);
}
</style>
