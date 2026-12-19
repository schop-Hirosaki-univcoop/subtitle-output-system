import { test } from "node:test";
import assert from "node:assert/strict";

import {
  SHORTCUT_SECTIONS,
  keyboardHelpSections,
  panelShortcutRows,
  splitAlternatives
} from "../src/events/keyboard-shortcuts.js";
import { EVENT_TOOLS, SHARED_TOOLS } from "../src/events/shell-state.js";

test("panelShortcutRows は番号の順に、パネルの名前を付ける", () => {
  assert.deepEqual(
    panelShortcutRows().map((row) => `${row.key}:${row.label}`),
    ["1:イベント", "2:日程", "3:テロップ操作", "4:GLリスト", "5:学部・学科設定", "6:ルビ辞書", "7:Pick Up Question", "8:操作ログ"]
  );
});

test("サイドバーのツールの番号は、上から順に並ぶ", () => {
  assert.deepEqual(EVENT_TOOLS.map((tool) => tool.shortcut), ["3", "4"]);
  assert.deepEqual(SHARED_TOOLS.map((tool) => tool.shortcut), ["5", "6", "7", "8"]);
});

test("keyboardHelpSections は、開いているパネルで効くものを「どこでも」の次に寄せる", () => {
  const sections = keyboardHelpSections("operator");
  assert.equal(sections[0].id, "global");
  assert.deepEqual(sections.slice(1, 3).map((section) => section.id), ["operator", "side-telop"]);
  assert.equal(sections[1].current, true);
  assert.equal(sections.find((section) => section.id === "lists").current, false);
  assert.equal(sections.length, SHORTCUT_SECTIONS.length);
});

test("keyboardHelpSections は、どのパネルでもないときは元の順のまま", () => {
  assert.deepEqual(
    keyboardHelpSections("logs").map((section) => section.id),
    SHORTCUT_SECTIONS.map((section) => section.id)
  );
});

test("splitAlternatives は「どちらか」を分け、/ キーそのものは分けない", () => {
  assert.deepEqual(splitAlternatives("Ctrl/⌘"), ["Ctrl", "⌘"]);
  assert.deepEqual(splitAlternatives("/"), ["/"]);
  assert.deepEqual(splitAlternatives("A"), ["A"]);
});
