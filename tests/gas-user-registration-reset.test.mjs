// code.gs の planUserRegistrationReset_（年度が変わったら利用者の登録をリセットするか）を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const gas = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL("../code.gs", import.meta.url), "utf8"), gas);
const plan = (date, recorded) => ({ ...gas.planUserRegistrationReset_(new Date(date), recorded) });

test("年度は5月1日から", () => {
  assert.equal(gas.userRegistrationFiscalYear_(new Date(2026, 3, 30)), 2025);
  assert.equal(gas.userRegistrationFiscalYear_(new Date(2026, 4, 1)), 2026);
  assert.equal(gas.userRegistrationFiscalYear_(new Date(2026, 11, 24)), 2026);
});

test("記録が無いときは、リセットせずに今の年度を記録するだけ（反映した日に全員の登録が消えない）", () => {
  assert.deepEqual(plan("2026-12-24T10:00:00", null), { reset: false, record: 2026 });
  assert.deepEqual(plan("2026-12-24T10:00:00", ""), { reset: false, record: 2026 });
});

test("年度が変わってから最初の実行でリセットし、同じ年度には2回リセットしない", () => {
  assert.deepEqual(plan("2027-04-30T10:00:00", "2026"), { reset: false, record: null });
  assert.deepEqual(plan("2027-05-01T03:00:00", "2026"), { reset: true, record: 2027 });
  // 5月1日に動かなくても、そのあとの最初の実行でリセットする
  assert.deepEqual(plan("2027-05-03T03:00:00", "2026"), { reset: true, record: 2027 });
  assert.deepEqual(plan("2027-05-04T03:00:00", "2027"), { reset: false, record: null });
});
