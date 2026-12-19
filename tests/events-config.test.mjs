import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  STAGE_SEQUENCE,
  PANEL_CONFIG,
  SHORTCUT_KEY_TO_PANEL,
  FOCUSABLE_SELECTOR
} from '../scripts/events/config.js';

test('STAGE_SEQUENCE is defined', () => {
  assert.deepEqual(STAGE_SEQUENCE, ['events', 'schedules', 'tabs']);
});

test('PANEL_CONFIG contains all panel configurations', () => {
  assert('events' in PANEL_CONFIG);
  assert('schedules' in PANEL_CONFIG);
  // 参加者リストは廃止した
  assert(!('participants' in PANEL_CONFIG));
  assert('gl' in PANEL_CONFIG);
  assert('gl-faculties' in PANEL_CONFIG);
  assert('operator' in PANEL_CONFIG);
  assert('dictionary' in PANEL_CONFIG);
  assert('pickup' in PANEL_CONFIG);
  assert('logs' in PANEL_CONFIG);
});

test('SHORTCUT_KEY_TO_PANEL は画面に並ぶ順に 1〜8 を割り当てる', () => {
  assert.deepEqual({ ...SHORTCUT_KEY_TO_PANEL }, {
    1: 'events',
    2: 'schedules',
    3: 'operator',
    4: 'gl',
    5: 'gl-faculties',
    6: 'dictionary',
    7: 'pickup',
    8: 'logs'
  });
});

test('FOCUSABLE_SELECTOR is defined', () => {
  assert(typeof FOCUSABLE_SELECTOR === 'string');
  assert(FOCUSABLE_SELECTOR.includes('a[href]'));
  assert(FOCUSABLE_SELECTOR.includes('button'));
  assert(FOCUSABLE_SELECTOR.includes('input'));
});
