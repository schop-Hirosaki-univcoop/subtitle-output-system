import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GAS_API_URL } from '../src/services/gas-url.js';
import {
  GENRE_ALL_VALUE,
  GENRE_OPTIONS,
  QUESTIONS_SUBTAB_KEY
} from '../src/lib/operator-constants.js';

test('GAS_API_URL is defined', () => {
  assert(typeof GAS_API_URL === 'string');
  assert(GAS_API_URL.startsWith('https://'));
  assert(!GAS_API_URL.includes(' ')); // 空白が除去されている
});

test('GENRE_ALL_VALUE is defined', () => {
  assert.equal(GENRE_ALL_VALUE, 'all');
});

test('GENRE_OPTIONS is defined', () => {
  assert.deepEqual(GENRE_OPTIONS, ['学び', '活動', '暮らし', '食・スポット', '移動・季節', 'その他']);
});

test('QUESTIONS_SUBTAB_KEY is defined', () => {
  assert.equal(QUESTIONS_SUBTAB_KEY, 'telop-ops-questions-subtab');
});
