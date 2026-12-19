<!-- FormField.vue: フォームフィールドのラッパーコンポーネント -->
<template>
  <div class="form-field" :class="fieldClass" :id="id" v-bind="dataAttributes">
    <div class="field-header">
      <label :for="fieldId">{{ label }}</label>
      <span v-if="required" class="field-tag field-tag--required">必須</span>
      <span v-else-if="optional" class="field-tag">任意</span>
    </div>
    <slot />
    <div v-if="hint" class="field-footer">
      <p class="field-hint">{{ hint }}</p>
    </div>
    <FormFieldError v-if="error" :error="error" :id="errorId" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import FormFieldError from './FormFieldError.vue';

const props = defineProps({
  label: {
    type: String,
    required: true,
  },
  fieldId: {
    type: String,
    required: true,
  },
  required: {
    type: Boolean,
    default: false,
  },
  optional: {
    type: Boolean,
    default: false,
  },
  hint: {
    type: String,
    default: '',
  },
  error: {
    type: String,
    default: '',
  },
  errorId: {
    type: String,
    default: '',
  },
  fieldClass: {
    type: String,
    default: '',
  },
  dataDepth: {
    type: [String, Number],
    default: null,
  },
  id: {
    type: String,
    default: '',
  },
});

const dataAttributes = computed(() => {
  const attrs = {};
  if (props.dataDepth !== null) {
    attrs['data-depth'] = String(props.dataDepth);
  }
  return attrs;
});
</script>

<style scoped>
/* 狭い画面で見出しが折り返しても、印は縮めず1行のまま */
.field-tag{
  flex:none;
  white-space:nowrap;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  padding:var(--padding-tag);
  border-radius:var(--radius-pill);
  border:0.0625rem solid rgba(80,104,142,.55);
  font-size:0.75rem;
  color:var(--muted);
  text-transform:uppercase;
  letter-spacing:0.125em;
}
.field-tag--required{
  color:#fca5a5;
  border-color:rgba(252,165,165,.6);
}
</style>
