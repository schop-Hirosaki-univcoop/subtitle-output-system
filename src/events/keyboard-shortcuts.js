// keyboard-shortcuts.js: 管理画面のキーボード操作の一覧（? で開く KeyboardHelpDialog.vue）の中身です。
// 各パネルの説明に並べていた操作の文章を、ここ1か所にまとめる。キーの処理そのものは、それぞれの画面の JS にある。
// keys は「同じ働きの押し方」の並び。1つの押し方は、同時に押すキーの並び（"Ctrl/⌘" は、どちらか一方）。
import { SHORTCUT_KEY_TO_PANEL } from "../../scripts/events/config.js";
import { STEPS, EVENT_TOOLS, SHARED_TOOLS } from "./shell-state.js";

/** パネルの名前（番号キーの一覧に使う） */
function panelLabel(panelId) {
  const entry = [...STEPS, ...EVENT_TOOLS, ...SHARED_TOOLS].find((item) => (item.panel || item.id) === panelId);
  return entry ? entry.label : panelId;
}

/** 番号キーで開くパネル（番号の順） */
export function panelShortcutRows() {
  return Object.entries(SHORTCUT_KEY_TO_PANEL)
    .map(([key, panelId]) => ({ key: String(key), panelId, label: panelLabel(panelId) }))
    .sort((a, b) => Number(a.key) - Number(b.key));
}

/**
 * 操作の一覧。panels は、そのパネルを開いているときに効くもの（空なら、どこでも）。
 * @type {ReadonlyArray<{ id: string, title: string, panels: string[], rows: { keys: string[][], text: string }[] }>}
 */
export const SHORTCUT_SECTIONS = Object.freeze([
  {
    id: "global",
    title: "どこでも",
    panels: [],
    rows: [
      { keys: [["?"]], text: "この一覧を開く" },
      { keys: [["F"]], text: "フルスクリーンの切り替え" },
      { keys: [["L"]], text: "ログアウト" },
      { keys: [["N"]], text: "ダイアログを閉じる（入力欄に入力中は効かない）" },
      { keys: [["/"]], text: "チャットの入力欄へ移る" }
    ]
  },
  {
    id: "lists",
    title: "一覧（イベント・日程・ルビ辞書・Pick Up Question）",
    panels: ["events", "schedules", "dictionary", "pickup"],
    rows: [
      { keys: [["↑"], ["↓"], ["Home"], ["End"]], text: "その1件だけを選ぶ" },
      { keys: [["Space"], ["Ctrl/⌘", "クリック"]], text: "選択に足す・外す（Pick Up Question は1件だけ）" },
      { keys: [["Enter"]], text: "イベント・日程は確定して次へ。ルビ辞書・Pick Up Question は編集" },
      { keys: [["Delete"]], text: "選んでいるものを削除" }
    ]
  },
  {
    id: "events-schedules",
    title: "イベント・日程のパネル",
    panels: ["events", "schedules"],
    rows: [
      { keys: [["A"]], text: "追加" },
      { keys: [["E"]], text: "選んでいるものを編集" },
      { keys: [["R"]], text: "再読み込み" },
      { keys: [["Ctrl/⌘", "P"]], text: "イベントの一覧を印刷（イベントのパネル）" }
    ]
  },
  {
    id: "operator",
    title: "テロップ操作のパネル",
    panels: ["operator"],
    rows: [
      { keys: [["Esc"]], text: "質問の選択を外す" },
      { keys: [["Alt/⌥", "T"]], text: "右サイドテロップを開いて移る" }
    ]
  },
  {
    id: "side-telop",
    title: "右サイドテロップ（Alt/⌥+T で移ったあと）",
    panels: ["operator"],
    rows: [
      { keys: [["↑"], ["↓"]], text: "文言を選ぶ" },
      { keys: [["A"]], text: "文言を追加" },
      { keys: [["E"]], text: "選んでいる文言を編集" },
      { keys: [["Delete"]], text: "選んでいる文言を削除" },
      { keys: [["M"]], text: "パネルへ戻る" }
    ]
  },
  {
    id: "gl",
    title: "GLリストのパネル",
    panels: ["gl"],
    rows: [{ keys: [["←"], ["→"]], text: "タブ（表示モード・応募一覧の見え方）を切り替える" }]
  },
  {
    id: "chat",
    title: "オペレーターチャット",
    panels: [],
    rows: [
      { keys: [["Ctrl/⌘", "Enter"]], text: "送信（入力欄で）" },
      { keys: [["Esc"]], text: "入力欄から、チャットの本文へ移る" },
      { keys: [["↑"], ["↓"]], text: "チャットの本文をスクロール" },
      { keys: [["M"]], text: "チャットの本文から、パネルへ戻る" }
    ]
  }
]);

/**
 * 一覧に出す順にします。開いているパネルで効くものを「どこでも」のすぐ後に寄せ、current を付ける。
 * @param {string} activePanel
 */
export function keyboardHelpSections(activePanel) {
  const isCurrent = (section) => section.panels.includes(activePanel);
  const [global, ...rest] = SHORTCUT_SECTIONS;
  const current = rest.filter(isCurrent);
  const others = rest.filter((section) => !isCurrent(section));
  return [global, ...current, ...others].map((section) => ({ ...section, current: isCurrent(section) }));
}

/** "Ctrl/⌘" のような「どちらか」を分けます。 */
export function splitAlternatives(key) {
  return key === "/" ? ["/"] : String(key).split("/");
}
