import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatDateTimeLocal, logError, wait } from '../scripts/events/helpers.js';
import { ensureString } from "../scripts/shared/text.js";

test('ensureString normalizes values to trimmed strings', () => {
  assert.equal(ensureString('hello'), 'hello');
  assert.equal(ensureString('  hello  '), 'hello');
  assert.equal(ensureString(null), '');
  assert.equal(ensureString(undefined), '');
  assert.equal(ensureString(123), '123');
});

test('formatDateTimeLocal formats date for datetime-local input', () => {
  const date = new Date(2025, 4, 10, 14, 30); // May 10, 2025 14:30
  const formatted = formatDateTimeLocal(date);
  assert.equal(formatted, '2025-05-10T14:30');
  
  const date2 = new Date(2025, 0, 1, 9, 5); // January 1, 2025 09:05
  const formatted2 = formatDateTimeLocal(date2);
  assert.equal(formatted2, '2025-01-01T09:05');
});

test('logError logs error to console', () => {
  const originalConsoleError = console.error;
  let loggedMessage = null;
  let loggedError = null;
  
  try {
    console.error = (message, error) => {
      loggedMessage = message;
      loggedError = error;
    };
    
    const error = new Error('Test error');
    logError('Context', error);
    
    assert(loggedMessage.includes('Context'));
    assert.equal(loggedError, error);
  } finally {
    console.error = originalConsoleError;
  }
});

test('wait returns a promise that resolves after delay', async () => {
  const start = Date.now();
  await wait(10);
  const elapsed = Date.now() - start;
  // タイミングの問題を考慮して、少し余裕を持たせる
  assert(elapsed >= 8); // 10ms の待機だが、実行時間のばらつきを考慮
});
