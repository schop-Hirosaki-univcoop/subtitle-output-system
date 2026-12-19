# デザインの基準（大きさと色の役割）

部品の大きさや色は、直接書かずに、役割の名前（`style.css` の `:root` の変数）で使います。
「一番近い値」ではなく「その部品が何であるか」で選びます。値はすべて [CSS のルール](./css-rules.md) に合っています（`npm test` で確かめる）。

## 字

| 変数 | 大きさ | 役割 |
| --- | --- | --- |
| `--font-size-caption` | 0.75rem（12px） | 補足・注記・バッジ・キーボード表示・時刻・件数 |
| `--font-size-body` | 0.875rem（14px） | 管理画面の本文・ボタン・ラベル・一覧の行（管理画面の `body` の大きさ） |
| `--font-size-input` | 1rem（16px） | 入力欄、参加者向けフォームの本文（iPhone で入力時に拡大されない大きさ） |
| `--font-size-heading-sm` | 1.125rem（18px） | パネル・カード・ダイアログの見出し |
| `--font-size-heading-lg` | 1.25rem（20px） | 画面の見出し |
| `--font-size-display` | 1.5rem（24px） | 参加者向けフォームの題名、目立たせる数字 |

## 間と padding

| 変数 | 値 | 役割 |
| --- | --- | --- |
| `--space-inner` | 0.25rem | 部品の中（アイコンと文字の間、見出しと補足の行の間など） |
| `--space-related` | 0.5rem | 関係する部品の間（ラベルと入力欄、ボタン同士、一覧の行同士、パネルの中の見出しと本文） |
| `--space-item` | 1rem | 項目・カードの間（フォームの項目、カード、見出しとボタンの塊） |
| `--space-section` | 2rem | パネル・セクションの間 |
| `--padding-tag` | 0.125rem 0.25rem | バッジ・タグ・キー表示 |
| `--padding-chip` | 0.25rem 0.5rem | 小さいボタン・絞り込みのチップ |
| `--padding-control` | 0.5rem 1rem | ボタン・入力欄、カードの中の小さな行（キーと値の行など） |
| `--padding-surface` | 1rem 2rem | カード・パネル・ダイアログ |
| `--padding-page` | 2rem 4rem | 画面全体の外枠（ログインのカード・全体を覆う読み込み中など） |
| `--padding-touch` | 1rem 2rem | 指で押す入力欄・ボタン・選択肢（参加者向けフォームを、タッチの画面 `@media (pointer: coarse)` で開いたとき。高さ 44px 以上） |

間（`--space-*`）は、きょうだいの要素の間に使います（親の `gap` に書く）。使い分けは [CSS のルール ⑦](./css-rules.md)。

## 線・角丸・影

| 変数 | 値 | 役割 |
| --- | --- | --- |
| `--border-width` | 0.0625rem | ふつうの線 |
| `--border-width-strong` | 0.125rem | 選択中・フォーカス |
| `--radius-tag` | 0.0625rem | `--padding-tag` の要素 |
| `--radius-chip` | 0.125rem | `--padding-chip` の要素 |
| `--radius-control` | 0.25rem | `--padding-control` の要素（ボタン・入力欄） |
| `--radius-surface` | 0.5rem | `--padding-surface` の要素（カード・パネル・ダイアログ） |
| `--radius-page` | 1rem | `--padding-page` の要素 |
| `--radius-touch` | 0.5rem | `--padding-touch` の要素 |
| `--radius-pill` | 64rem | 丸い形（バッジ・タグ。両端が半円になる） |
| `--shadow-float` | `0 0.5rem 1rem` | 浮いた部品（メニューなど） |
| `--shadow-dialog` | `0 1rem 2rem` | ダイアログ |

## 色

| 変数 | 役割 |
| --- | --- |
| `--color-bg` | ページの背景 |
| `--color-surface` / `--color-surface-raised` | パネル・カード / ダイアログ・メニュー |
| `--color-text` / `--color-text-muted` | 本文 / 補足 |
| `--color-border` | 枠 |
| `--color-primary` | 主な操作（追加・保存・決定）。追加のボタンはどの画面も `.btn-primary` にそろえる |
| `--color-accent` | リンク・フォーカス |
| `--color-standby` | **STANDBY**（選択中・次に出すもの）：青。太い枠と「STANDBY」の札 |
| `--color-onair` | **ON AIR**（送出中の質問・表示中のサイドテロップ）：赤の**塗り**と「ON AIR」の札 |
| `--color-success` / `--color-warn` | 完了・接続中 / 未接続・確認が必要 |
| `--color-danger` | 削除・エラー：赤の**文字と枠だけ**（塗らない）。確認のダイアログの中の削除のボタンだけ塗る |
| `--color-pickup` | Pick Up Question の印 |

### 赤の使い分け（放送の慣習に合わせる）

- 放送では「ON AIR は赤、STANDBY は青」が慣習なので、それに合わせる。
- 赤は「ON AIR」と「削除・エラー」の2つの意味を持つので、**色だけでなく形と文字で区別する**。塗りの赤は ON AIR だけ。削除・エラーは赤の文字と枠で、エラーには文を添える。

## 当て直しの進め方

`style.css` の大部分は、CSS のルールを入れたとき（#766）に一番近い値へ機械的にそろえたままです。events とオペレーター画面をパネルごとに Vue に移すときに、そのパネルの大きさと色をこの表の役割で当て直します。
