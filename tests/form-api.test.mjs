import { test } from "node:test";
import assert from "node:assert/strict";

import { readGlFormSlug, buildGlApplicationPayload } from "../scripts/gl-form/gl-form-service.js";
import { normalizeContextData } from "../scripts/question-form/context-data.js";

test("GL 応募フォーム：URL の ?evt= から slug を取り出す", () => {
  assert.equal(readGlFormSlug("?evt=%20open%20"), "open");
  assert.equal(readGlFormSlug("?x=1"), "");
  assert.equal(readGlFormSlug(""), "");
});

test("GL 応募フォーム：保存する中身。所属のいちばん下の段を department にし、空の性別と備考は入れない", () => {
  const payload = buildGlApplicationPayload({
    eventId: "ev",
    slug: "open",
    timestamp: "TS",
    fields: {
      name: " 山田 ",
      phonetic: "ヤマダ",
      grade: "2年",
      gender: "",
      faculty: "人文社会科学部",
      email: "a@example.com",
      club: "",
      note: " ",
      shifts: { s1: true },
      privacyConsent: true,
      academicPath: [
        { label: "学科", value: "文化創生課程", displayLabel: "文化創生課程" },
        { label: "コース", value: "", displayLabel: "" },
        { label: "専攻", value: "その他の専攻", isCustom: true }
      ]
    }
  });
  assert.deepEqual(payload, {
    name: "山田",
    phonetic: "ヤマダ",
    grade: "2年",
    faculty: "人文社会科学部",
    department: "その他の専攻",
    academicPath: [
      { label: "学科", value: "文化創生課程", display: "文化創生課程", isCustom: false },
      { label: "専攻", value: "その他の専攻", display: "その他の専攻", isCustom: true }
    ],
    email: "a@example.com",
    club: "",
    shifts: { s1: true },
    eventId: "ev",
    slug: "open",
    createdAt: "TS",
    updatedAt: "TS",
    privacyConsent: true
  });
});

test("質問フォーム：リンクから読んだ情報を、空白を除いた文字列にそろえる。オブジェクトでなければ null", () => {
  assert.deepEqual(normalizeContextData({ eventId: " ev ", eventName: "イベント", scheduleLabel: null }), {
    eventId: "ev",
    eventName: "イベント",
    scheduleId: "",
    scheduleLabel: "",
    scheduleDate: "",
    scheduleLocation: "",
    scheduleStart: "",
    scheduleEnd: "",
    guidance: ""
  });
  assert.equal(normalizeContextData(null), null);
});
