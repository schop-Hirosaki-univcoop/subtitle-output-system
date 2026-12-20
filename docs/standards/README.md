# 開発標準ディレクトリ

このディレクトリには、プロジェクトの開発標準が格納されています。

## ドキュメント一覧

- **development-standards.md**: 開発標準 - プロジェクト全体における開発標準を定義。コードの一貫性、可読性、保守性を向上させることを目的としています。
- **refactoring-axes.md**: リファクタリング評価軸 - 甲〜癸の10軸で、構造上の問題の有無と改善の方向を判断するための基準。
- **design-tokens.md**: デザインの基準 - 字・間・padding・線・角丸・影・色を役割の名前（CSS の変数）で使う。ON AIR は赤の塗り、STANDBY は青、削除・エラーは赤の文字と枠。
- **css-rules.md**: CSS のルール - 相対単位・長さは 1rem × 2ⁿ・padding は V 2V・字は6つの大きさ・JS で作らない。`npm test` で確かめる。
- **display-rules.md**: ディスプレイの決まり - display.html・display2.html（OBS 33 のブラウザソース、16:9・セーフエリア 95%）だけの決まり。長さは vw、書体は源暎ゴシック、なめらかな縁取り、文字と縁取りの比 4.5 以上、文節で改行して長体と行数を決める、CSS でできることは CSS で。
- **ui-conventions.md**: 画面の決まり - 追加のボタン（見出しの右の「〇〇を追加」からダイアログ）・「再読み込み」・「ディスプレイ」などの呼び方。
- **vue-architecture.md**: Vue の作りの決まり - ディスプレイ以外は全部 Vue。置き場所（部品・状態・composable・services・lib）、状態は `reactive` のモジュール（Pinia なし）、パネルは状態で切り替え（vue-router なし）、Firebase と GAS は services、見た目は部品の `<style scoped>`、移し方。

## 関連ドキュメント

仕様書については、[`../specifications/`](../specifications/) を参照してください。
