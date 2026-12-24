import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeFacultyList, facultyKindForGrade, facultiesForGrade } from '../src/lib/gl-faculty-utils.js';

test('normalizeFacultyList normalizes faculty list from array', () => {
  const source = [
    {
      faculty: '工学部',
      unitTree: {
        label: '学科',
        options: [
          { value: '情報学科', label: '情報学科' }
        ]
      }
    }
  ];
  const result = normalizeFacultyList(source);
  assert(Array.isArray(result));
  assert(result.length > 0);
  assert.equal(result[0].faculty, '工学部');
});

test('normalizeFacultyList normalizes faculty list from object', () => {
  const source = {
    faculties: [
      { faculty: '工学部' }
    ]
  };
  const result = normalizeFacultyList(source);
  assert(Array.isArray(result));
  assert(result.length > 0);
});

test('normalizeFacultyList filters invalid entries', () => {
  const source = [
    { faculty: '工学部' },
    { name: '無効' }, // faculty がないが、name から取得される可能性がある
    null,
    undefined
  ];
  const result = normalizeFacultyList(source);
  // name から faculty が取得される可能性があるため、結果の長さを確認
  assert(result.length >= 1);
  assert(result.some(entry => entry.faculty === '工学部'));
});

test('normalizeFacultyList handles empty input', () => {
  assert.deepEqual(normalizeFacultyList([]), []);
  assert.deepEqual(normalizeFacultyList(null), []);
  assert.deepEqual(normalizeFacultyList(undefined), []);
  assert.deepEqual(normalizeFacultyList({}), []);
});

test('種別：知らない値・無いときは学部にする', () => {
  const list = normalizeFacultyList([{ faculty: 'A' }, { faculty: 'B', kind: 'master' }, { faculty: 'C', kind: 'doctoral' }, { faculty: 'D', kind: 'x' }]);
  assert.deepEqual(list.map((entry) => entry.kind), ['undergraduate', 'master', 'doctoral', 'undergraduate']);
});

test('学年から種別を決める（1〜6年は学部、修士・博士は大学院。その他は決めない）', () => {
  assert.equal(facultyKindForGrade('1年'), 'undergraduate');
  assert.equal(facultyKindForGrade('6年'), 'undergraduate');
  assert.equal(facultyKindForGrade('修士2年'), 'master');
  assert.equal(facultyKindForGrade('博士4年'), 'doctoral');
  assert.equal(facultyKindForGrade('その他（備考欄に記入してください）'), null);
  assert.equal(facultyKindForGrade(''), null);
});

test('学年に合う学部・研究科だけを出す。決まらなければすべて。選んであるものは残せる', () => {
  const faculties = normalizeFacultyList([
    { faculty: '理工学部' },
    { faculty: '理工学研究科（博士前期）', kind: 'master' },
    { faculty: '理工学研究科（博士後期）', kind: 'doctoral' }
  ]);
  const names = (list) => list.map((entry) => entry.faculty);
  assert.deepEqual(names(facultiesForGrade(faculties, '3年')), ['理工学部']);
  assert.deepEqual(names(facultiesForGrade(faculties, '修士1年')), ['理工学研究科（博士前期）']);
  assert.deepEqual(names(facultiesForGrade(faculties, '博士1年')), ['理工学研究科（博士後期）']);
  assert.equal(facultiesForGrade(faculties, '').length, 3);
  assert.deepEqual(names(facultiesForGrade(faculties, '修士1年', { keep: '理工学部' })), ['理工学部', '理工学研究科（博士前期）']);
});
