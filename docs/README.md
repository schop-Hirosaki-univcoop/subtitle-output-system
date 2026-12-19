# ドキュメントディレクトリ

このディレクトリには、プロジェクトに関する各種ドキュメントが格納されています。

## 重要なドキュメント

### 仕様書

システムの仕様に関するドキュメントは [`specifications/`](./specifications/) ディレクトリに格納されています。

- [要件定義書](./specifications/requirements.md) - システムの機能要件、非機能要件、制約事項、用語定義
- [基本設計書](./specifications/basic-design.md) - システム構成、データベース設計、認証・認可設計、モジュール設計、通信設計
- [画面仕様書](./specifications/screen-specification.md) - 各画面のレイアウト、機能、認証・認可、遷移

### 開発標準

プロジェクトの開発標準は [`standards/`](./standards/) ディレクトリに格納されています。

- [開発標準](./standards/development-standards.md) - プロジェクト全体における開発標準。コードの一貫性、可読性、保守性を向上させることを目的としています
- ほかの決まり（Vue の作り・CSS のルール・デザインの基準・ディスプレイ・画面の決まり・リファクタリングの評価軸）は [standards/README.md](./standards/README.md) の一覧から

### 仕組みの説明

- [日程の競合処理](./schedule-conflict.md) - 複数のオペレーターが同じイベントを操作するとき、ディスプレイの日程をどう決めるか
- [Firebase のデータ構造](./firebase-data-structure.md) - Realtime Database のノードと権限（`firebase.rules.json` と合わせる）
- [ブラウザに保存するものと、テロップ操作が読み書きする場所](./storage-and-paths.md)
- [ログインから画面が使えるようになるまで](./login-to-loader-flow.md)
- [GAS の窓口（gasApi）](./api-client.md)
- [印刷プレビューのメモ](./print-preview-notes.md)

### 開発と反映

- [ローカルの確認環境](./local-emulator.md) - 本番に触れずに、全部の画面を手元で動かす（エミュレーターとローカルの GAS）。ビルドしたページでの確かめ方も
- [手動デプロイ チェックリスト](./manual-deploy-checklist.md) - `firebase.rules.json` と `code.gs` は自動で反映されないため、反映手順と未反映の変更一覧をここで管理します
- [ルールと GAS の反映を CI に組み込む手順](./ci-backend-deploy-guide.md)
- 画面は、`main` にマージすると GitHub Actions がビルドして GitHub Pages に公開します（`.github/workflows/deploy.yml`）
