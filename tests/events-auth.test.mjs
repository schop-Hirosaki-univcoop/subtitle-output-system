import { test } from "node:test";
import assert from "node:assert/strict";

import { pickResumeCredential, isPermissionError, adminAccessErrorMessage } from "../src/lib/auth-session.js";
import { formatUserLabel } from "../src/events/auth-state.js";
import { isRegisteredInternalStaff } from "../src/events/internal-staff-registration-state.js";

const GOOGLE = "google.com";

test("pickResumeCredential は、引き継ぎがあればそれを、無ければログインのときの確認に残したものを使う", () => {
  assert.deepEqual(pickResumeCredential({ idToken: "a" }, { credential: { idToken: "b" } }, GOOGLE), {
    providerId: GOOGLE,
    idToken: "a",
    accessToken: ""
  });
  assert.deepEqual(pickResumeCredential(null, { credential: { accessToken: "c", providerId: "x" } }, GOOGLE), {
    providerId: "x",
    idToken: "",
    accessToken: "c"
  });
  assert.equal(pickResumeCredential({ idToken: "  " }, null, GOOGLE), null);
  assert.equal(pickResumeCredential(null, { credential: {} }, GOOGLE), null);
});

test("isPermissionError は、権限が無くて失敗したものだけを見分ける", () => {
  assert.equal(isPermissionError(Object.assign(new Error("x"), { code: "EVENT_INDEX_ACCESS_DENIED" })), true);
  assert.equal(isPermissionError({ code: "PERMISSION_DENIED" }), true);
  assert.equal(isPermissionError(new Error("Permission denied")), true);
  assert.equal(isPermissionError(new Error("アクセス権限がありません")), true);
  assert.equal(isPermissionError(new Error("network error")), false);
  assert.equal(isPermissionError(null), false);
});

test("adminAccessErrorMessage は、users シートに無い人とそれ以外を分ける", () => {
  assert.match(adminAccessErrorMessage("Not in users sheet"), /アクセス権限がありません/);
  assert.match(adminAccessErrorMessage("timeout"), /権限の確認に失敗しました/);
});

test("formatUserLabel は、名前とメールの両方があれば「名前 (メール)」にする", () => {
  assert.equal(formatUserLabel({ displayName: "山田", email: "a@example.com" }), "山田 (a@example.com)");
  assert.equal(formatUserLabel({ displayName: " ", email: "a@example.com" }), "a@example.com");
  assert.equal(formatUserLabel({ displayName: "山田" }), "山田");
  assert.equal(formatUserLabel(null), "");
});

test("isRegisteredInternalStaff は、内部の応募でメールが同じものがあるかを、大文字と小文字を区別せずに見る", () => {
  const applications = {
    a: { sourceType: "internal", email: "Staff@Example.com" },
    b: { sourceType: "external", email: "guest@example.com" }
  };
  assert.equal(isRegisteredInternalStaff(applications, "staff@example.com "), true);
  assert.equal(isRegisteredInternalStaff(applications, "guest@example.com"), false);
  assert.equal(isRegisteredInternalStaff(null, "staff@example.com"), false);
  assert.equal(isRegisteredInternalStaff(applications, ""), false);
});
