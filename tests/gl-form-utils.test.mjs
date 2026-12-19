import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CUSTOM_OPTION_VALUE, parseTimestamp, formatPeriod, formatShiftRange, formatScheduleOption, parseSchedules } from '../src/lib/gl-form-utils.js';
import { ensureString } from "../src/lib/text.js";

test('CUSTOM_OPTION_VALUE is defined', () => {
  assert.equal(CUSTOM_OPTION_VALUE, '__custom');
});

test('ensureString normalizes values to trimmed strings', () => {
  assert.equal(ensureString(null), '');
  assert.equal(ensureString(undefined), '');
  assert.equal(ensureString('  value  '), 'value');
  assert.equal(ensureString(123), '123');
  assert.equal(ensureString(''), '');
});

test('parseTimestamp parses numeric timestamps', () => {
  assert.equal(parseTimestamp(1234567890000), 1234567890000);
  assert.equal(parseTimestamp('1234567890000'), 1234567890000);
  assert.equal(parseTimestamp(0), 0);
});

test('parseTimestamp parses date strings', () => {
  const timestamp = parseTimestamp('2025-01-15T10:30:00Z');
  assert(Number.isFinite(timestamp));
  assert(timestamp > 0);
});

test('parseTimestamp returns 0 for invalid values', () => {
  assert.equal(parseTimestamp(null), 0);
  assert.equal(parseTimestamp(undefined), 0);
  assert.equal(parseTimestamp(''), 0);
  assert.equal(parseTimestamp('invalid'), 0);
  assert.equal(parseTimestamp(NaN), 0);
});

test('formatPeriod formats period with start and end', () => {
  const startAt = new Date('2025-01-15T10:00:00+09:00').getTime();
  const endAt = new Date('2025-01-15T12:30:00+09:00').getTime();
  const result = formatPeriod(startAt, endAt);
  assert(result.includes('1/15'));
  assert(result.includes('〜'));
  assert(result.includes('10:00'));
  assert(result.includes('12:30'));
});

test('formatPeriod formats period with only start', () => {
  const startAt = new Date('2025-01-15T10:00:00+09:00').getTime();
  const result = formatPeriod(startAt, null);
  assert(result.includes('1/15'));
  assert(result.includes('10:00'));
  assert(result.includes('から募集開始'));
});

test('formatPeriod formats period with only end', () => {
  const endAt = new Date('2025-01-15T12:30:00+09:00').getTime();
  const result = formatPeriod(null, endAt);
  assert(result.includes('1/15'));
  assert(result.includes('12:30'));
  assert(result.includes('まで募集'));
});

test('formatPeriod returns empty string when both are null', () => {
  assert.equal(formatPeriod(null, null), '');
  assert.equal(formatPeriod(undefined, undefined), '');
});

test('formatShiftRange formats range with start and end on same day', () => {
  const startAt = new Date('2025-01-15T10:00:00+09:00').getTime();
  const endAt = new Date('2025-01-15T12:30:00+09:00').getTime();
  const result = formatShiftRange(startAt, endAt, null);
  assert(result.includes('1/15'));
  assert(result.includes('10:00'));
  assert(result.includes('12:30'));
  assert(result.includes('〜'));
});

test('formatShiftRange formats range across different days', () => {
  const startAt = new Date('2025-01-15T23:00:00+09:00').getTime();
  const endAt = new Date('2025-01-16T08:00:00+09:00').getTime();
  const result = formatShiftRange(startAt, endAt, null);
  assert(result.includes('1/15'));
  assert(result.includes('1/16'));
});

test('formatShiftRange uses fallback date when times are missing', () => {
  const result = formatShiftRange(null, null, '2025-01-15');
  assert(result.includes('1/15'));
});

test('formatShiftRange returns empty string when all inputs are missing', () => {
  assert.equal(formatShiftRange(null, null, ''), '');
  assert.equal(formatShiftRange(null, null, null), '');
});

test('formatScheduleOption formats schedule with range and label', () => {
  const schedule = {
    id: 'sch1',
    label: '昼の部',
    date: '2025-01-15',
    startAt: new Date('2025-01-15T10:00:00+09:00').getTime(),
    endAt: new Date('2025-01-15T12:30:00+09:00').getTime()
  };
  const result = formatScheduleOption(schedule);
  assert(result.includes('昼の部'));
  assert(result.includes('1/15'));
});

test('formatScheduleOption falls back to label when range is missing', () => {
  const schedule = {
    id: 'sch1',
    label: '未定',
    date: null,
    startAt: null,
    endAt: null
  };
  const result = formatScheduleOption(schedule);
  assert.equal(result, '未定');
});

test('formatScheduleOption falls back to id when label and range are missing', () => {
  const schedule = {
    id: 'sch1',
    label: '',
    date: null,
    startAt: null,
    endAt: null
  };
  const result = formatScheduleOption(schedule);
  assert.equal(result, 'sch1');
});

test('parseSchedules parses array of schedules', () => {
  const result = parseSchedules([
    { id: 'sch1', label: '昼の部', date: '2025-01-15', startAt: 1234567890000, endAt: 1234567890000 },
    { id: 'sch2', label: '夜の部' }
  ]);
  assert.equal(result.length, 2);
  assert.equal(result[0].id, 'sch1');
  assert.equal(result[0].label, '昼の部');
  assert.equal(result[1].id, 'sch2');
});

test('parseSchedules parses object with schedule entries', () => {
  const result = parseSchedules({
    sch1: { id: 'sch1', label: '昼の部', startAt: 1234567890000 },
    sch2: { label: '夜の部' }
  });
  assert(result.length >= 1);
  assert.equal(result[0].id, 'sch1');
});

test('parseSchedules filters out entries without id', () => {
  const result = parseSchedules([
    { label: 'No ID' },
    { id: 'sch1', label: 'Valid' }
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'sch1');
});

test('parseSchedules returns empty array for invalid input', () => {
  assert.deepEqual(parseSchedules(null), []);
  assert.deepEqual(parseSchedules(''), []);
  assert.deepEqual(parseSchedules([]), []);
});

import { resolveLastEventDate, formatJapaneseDate } from "../src/lib/gl-form-utils.js";

test("resolveLastEventDate: いちばん遅い日程の日付（終わり・始まり・日付の順に見る）", () => {
  const schedules = [
    { id: "s1", date: "2026-12-18", startAt: 0, endAt: 0 },
    { id: "s2", date: "", startAt: new Date(2026, 11, 19, 10).getTime(), endAt: new Date(2026, 11, 19, 12).getTime() },
    { id: "s3", date: "2026-12-05" }
  ];
  assert.deepEqual(resolveLastEventDate(schedules), { year: 2026, month: 12, day: 19 });
  assert.equal(formatJapaneseDate(resolveLastEventDate(schedules)), "2026年12月19日");
});

test("resolveLastEventDate: 日程が無ければ null（学年の見出しに日付を付けない）", () => {
  assert.equal(resolveLastEventDate([]), null);
  assert.equal(resolveLastEventDate([{ id: "x", date: "未定" }]), null);
  assert.equal(formatJapaneseDate(null), "");
});
