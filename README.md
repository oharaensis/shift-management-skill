# 製造現場シフト管理スキル

**AIエージェントに「シフト組んで」と言うだけで、製造ラインの人員配置を自動生成し、Googleカレンダーに登録し、Discordで管理者に報告する。**
欠勤メールが来たら代替案を3つ提示し、承認されれば即座にカレンダーを更新する — 中小製造業のシフト管理を丸ごと自動化するスキルパッケージ。

## デモ

[![デモ動画](https://img.youtube.com/vi/pnU3xciDBAw/maxresdefault.jpg)](https://youtu.be/pnU3xciDBAw)

> 3分間のデモ動画: シフト自動生成、欠勤対応、カレンダー同期の一連の流れ

### 動作例: 自動シフト生成

```
ユーザー: 来週のシフトを自動生成してください
```

エージェントが以下を実行:
1. ワーカー10名のスキル・勤務可能日・希望休を取得
2. 5ラインに優先度順で配置（スキルマッチ + 時間帯重複防止）
3. Googleカレンダーにイベント作成
4. Discordに配置結果を通知

```
※以下はサンプル出力です。

📅 自動シフト生成: 2026年3月23日(月)
  [検査ライン]    佐藤花子, 西村かおり, 伊藤健二
  [組立ライン第1] 田中太郎, 鈴木一郎, 中村さくら
  [加工ライン]    山本大輔, 清水隆志, 小林正樹
  [溶接ライン]    吉田大地, 加藤裕子, 木村亜希
  [包装ライン]    高橋美咲, 村上翔太
```

### 動作例: 欠勤対応

```
ワーカーからのメール: 「明日体調不良で休みます」
```

エージェントが自動で:
1. 欠勤ログ記録 + 影響分析（どのラインが何人不足か）
2. 3つの対応案をDiscordに提示（代替手配 / 縮小運転 / 社員投入）
3. 候補者に打診メール送信
4. 管理者がDiscordで「1番で」→ カレンダー更新 + 完了報告

### API入出力の例

```bash
# ワーカー一覧を取得
curl -sL "${GAS_URL}?action=workers&status=active"
```
```json
{
  "success": true,
  "data": [
    {
      "id": "W001", "name": "田中太郎", "employmentType": "正社員",
      "availableDays": "月,火,水,木,金", "status": "active",
      "skills": [{ "skillName": "組立", "level": 5, "certified": true }]
    }
  ]
}
```

```bash
# 30日先のシフトを自動生成
curl -s -o /dev/null -w '%{redirect_url}' -X POST "${GAS_URL}" \
  -H "Content-Type: application/json" \
  -d '{"action":"runAutoShiftPlanner","apiKey":"YOUR_KEY"}' | xargs curl -sL
```
```json
{ "success": true, "message": "自動シフト生成を実行しました (対象: 2026-04-21)" }
```

## クイックスタート（最短で試す）

```bash
# 1. GASをデプロイ（詳細は下記セットアップ手順）
cd gas && npm install && npm run build && clasp push --force && clasp deploy

# 2. Script Properties を設定（GASエディタ → プロジェクトの設定）

# 3. ヘルスチェック
curl -sL "${GAS_URL}?action=health"
# → {"success":true,"status":"ok"} が返ればOK

# 4. SKILL.md をエージェントに配置
cp SKILL.md ~/.claude/skills/shift-management/SKILL.md

# 5. エージェントに話しかける
# 「ワーカー一覧を見せて」「来週のシフトを組んで」
```

## 概要

このスキルは中小製造業の現場管理者向けに設計されており、以下の業務を自動化・支援する：

| カテゴリ | 機能 |
|---------|------|
| シフト計画 | 自動シフト生成（30日先）、週次計画、カバレッジ分析 |
| 欠勤対応 | メール検知→3案生成→承認→カレンダー更新 |
| ワーカー管理 | 勤務希望メール自動処理、希望休、学習メモ、リマインドメール |
| ライン管理 | 生産能力テーブル、最少/最大人数、メタデータ |
| 連携 | Googleカレンダー双方向同期、Discord通知、Gmail送信 |
| 設定 | スプレッドシートのカスタムメニューからワンクリック変更 |

## システム要件

| コンポーネント | 用途 |
|--------------|------|
| Google Apps Script (GAS) | API ゲートウェイ（Web App デプロイ） |
| Google Spreadsheet ×2 | マスタデータ + シフトデータの保存 |
| Google Calendar | シフト配置・欠勤イベントの管理 |
| Gmail | ワーカーへの連絡・打診メール |
| Discord Webhook ×2 | 通常通知 + 緊急通知チャンネル |

## ディレクトリ構成

```
shift-management-skill/
├── SKILL.md                       # スキル本体（AIエージェントが読む）
├── README.md                      # このファイル（セットアップガイド）
├── SETUP-GUIDE.md                 # エージェント管理者向け指示書
├── CHANGELOG.md                   # 変更履歴（v9〜v23）
├── gas/                           # GAS Web App ソースコード一式
│   ├── src/                       #   TypeScript ソース
│   │   ├── main.ts                #     エントリポイント（doGet/doPost）
│   │   ├── config.ts              #     設定・Script Properties
│   │   ├── routes/                #     APIルーティング
│   │   ├── services/              #     外部サービス連携
│   │   ├── triggers/              #     時間・イベントトリガー
│   │   ├── usecases/              #     ビジネスロジック
│   │   ├── validators/            #     バリデーション
│   │   ├── formatters/            #     メッセージフォーマッタ
│   │   └── utils/                 #     ユーティリティ
│   ├── package.json               #   npm依存定義
│   ├── tsconfig.json              #   TypeScript設定
│   ├── scripts/copy-assets.js     #   ビルド補助
│   └── .clasp.json.template       #   clasp設定テンプレート
├── references/                    # 詳細ドキュメント（AIエージェント参照用）
│   ├── api-reference.md           #   全APIエンドポイント詳細
│   ├── assignment-rules.md        #   配置アルゴリズム（4フェーズ）
│   ├── calendar-structure.md      #   Googleカレンダー構造定義
│   └── absence-workflow.md        #   欠勤対応ワークフロー
└── assets/                        # サンプルデータ・設定スクリプト
    ├── spreadsheet-menu.gs        #   カスタムメニュー（スプレッドシートに貼る）
    ├── worker_master.csv          #   ワーカーマスタ サンプル（10名）
    ├── line_master.csv            #   ラインマスタ サンプル（5ライン）
    ├── skill_master.csv           #   スキルマスタ サンプル
    ├── role_master.csv            #   ロールマスタ サンプル
    └── sample-api-response.json   #   APIレスポンスのサンプル
```

## セットアップ手順

### 1. GAS Web App のデプロイ

#### 方法A: clasp（推奨）

```bash
# 1. clasp をインストール（未導入の場合）
npm install -g @google/clasp

# 2. Googleアカウントでログイン
clasp login

# 3. GASプロジェクトを作成
clasp create --type webapp --title "シフト管理エージェント"

# 4. 生成された .clasp.json のscriptIdを控える

# 5. gas/ ディレクトリに移動して依存をインストール
cd gas
npm install

# 6. .clasp.json.template をコピーして scriptId を設定
cp .clasp.json.template .clasp.json
# .clasp.json の scriptId を手順4で控えたIDに書き換える

# 7. ビルド＆デプロイ
npm run build
clasp push --force
clasp deploy
```

#### 方法B: 手動コピー

1. [script.google.com](https://script.google.com) で新規プロジェクトを作成
2. `gas/src/` 配下の `.ts` ファイルの内容をGASエディタに貼り付け（拡張子は `.gs` に変更）
3. `appsscript.json` と `.html` ファイルも同様にコピー
4. デプロイ → ウェブアプリ → 「全員がアクセス可能」でデプロイ
5. デプロイ URL を控える

### 2. Google Spreadsheet の準備

#### マスタ用スプレッドシート

以下のシートを作成し、ヘッダー行を設定する：

**workers シート**
```
id | name | email | phone | employmentType | availableDays | maxHoursPerWeek | status | reminderEnabled | notes | createdAt | updatedAt
```

**lines シート**
```
id | name | area | requiredWorkers | minWorkers | maxWorkers | capacityTable | requiredSkills | priority | operatingHours | status | flexibleStaffing | notes | metadata | createdAt | updatedAt
```

**worker_skills シート**
```
workerId | skillName | level | certified | certifiedDate
```

**worker_drafts / line_drafts シート** — 登録承認フロー用

#### シフト用スプレッドシート

**daily_assignments シート**
```
id | date | lineId | lineName | workerId | workerName | shift | status | proposalId | calendarEventId | createdAt | updatedAt
```

**absence_logs シート**
```
id | workerId | workerName | date | reason | type | notifiedAt | source | emailMessageId | handledBy | proposalId | status | createdAt
```

**proposal_logs / approval_logs / confirmation_queue / audit_logs シート**

> サンプルデータは `assets/` フォルダの CSV を参照

### 3. GAS Script Properties の設定

GAS エディタ → プロジェクトの設定 → スクリプトプロパティ に以下を登録：

| プロパティ | 値 |
|-----------|-----|
| `MASTER_SPREADSHEET_ID` | マスタ用スプレッドシートのID |
| `SHIFT_SPREADSHEET_ID` | シフト用スプレッドシートのID |
| `SHIFT_CALENDAR_ID` | シフトカレンダーのID |
| `MANAGER_EMAIL` | 管理者のメールアドレス |
| `AGENT_API_KEY` | 任意の認証キー文字列 |
| `DISCORD_WEBHOOK_URL` | 通常通知用 Discord Webhook URL |
| `DISCORD_URGENT_WEBHOOK_URL` | 緊急通知用 Discord Webhook URL |
| `AUTO_SEND_INQUIRY` | `false`（安全のためデフォルト無効） |
| `AUTO_SHIFT_PLANNER_ENABLED` | `true`（自動シフト生成の有効/無効） |
| `REMINDER_MAIL_ENABLED` | `true`（リマインドメールの有効/無効） |

### 4. Gmail ラベルの設定

| ラベル名 | フィルタ条件 |
|---------|------------|
| `shift-absence` | 件名: 欠勤, 休み, 出勤できない |
| `shift-response` | 件名: Re: 出勤打診, 出勤可能, 対応可能 |
| `shift-worker-request` | 件名/本文: 有給, 希望休, 勤務変更, シフト変更, 曜日変更, 介護, 通院, 育児 |

### 5. カスタムメニューの設置（非エンジニア向け設定UI）

スプレッドシート上のメニューから、再デプロイなしで設定を切り替えられます。

#### セットアップ手順

1. マスタ用スプレッドシートを開く
2. **拡張機能 → Apps Script** をクリック
3. エディタが開くので、既存のコードを全て消す
4. `assets/spreadsheet-menu.gs` の内容を貼り付ける
5. ファイル先頭の `GAS_URL` と `API_KEY` を自分の環境に書き換える
6. 保存（Ctrl+S）してスプレッドシートに戻る
7. ページをリロードすると、メニューバーに **「⚙️ シフト管理設定」** が表示される
8. 初回クリック時に権限の承認ダイアログが出るので「許可」する

#### メニュー項目

| メニュー | 説明 | デフォルト |
|---------|------|-----------|
| 📋 現在の設定を確認 | 全設定の状態を一覧表示 | — |
| 📧 打診メール自動送信 | ON=即送信 / OFF=下書きのみ | OFF |
| 📅 自動シフト生成（30日先） | ON=毎日自動配置 / OFF=手動 | ON |
| 🔔 リマインドメール（22時） | ON=毎晩送信 / OFF=停止 | ON |
| 🐛 デバッグモード | ON=詳細ログ / OFF=通常 | OFF |

#### 仕組み

バインドスクリプトがメインGAS Web Appの `getSettings` / `updateSettings` APIを呼び出して、Script Propertiesを直接変更します。コードの変更や再デプロイは不要です。

> **注意**: `API_KEY` がスクリプト内に記載されるため、スプレッドシートの共有範囲にはご注意ください。

### 6. GAS トリガーの設定

| トリガー | 関数 | スケジュール | 設定方法 |
|---------|------|------------|---------|
| 欠勤メールラベル付与 | `labelNewAbsenceEmails` | 5分おき | 時間主導型 |
| カレンダー変更検知 | `onCalendarChange` | カレンダー更新時 | 下記参照 |
| リマインドメール | `reminderMailTrigger` | 毎日 22:00 | 時間主導型 |

#### `onCalendarChange` トリガーの設定

カレンダーでの削除・時間変更をスプレッドシートに自動反映するために必要です：

1. GASエディタ → 左メニューの**トリガー（時計アイコン）**
2. 右下の **「トリガーを追加」**
3. 実行する関数: `onCalendarChange`
4. イベントのソース: **カレンダーから**
5. カレンダーのオーナー: GASを実行しているアカウントのメールアドレス
6. カレンダー: シフト管理用カレンダーを選択
7. 保存

### 7. AIエージェントへの組み込み

#### Claude Code の場合

`SKILL.md` を `~/.claude/skills/shift-management/SKILL.md` に配置する。
`references/` フォルダも同じディレクトリにコピーする。

#### OpenClaw の場合

スキルファイルをプロンプトとして読み込み、GAS URL と API Key を環境変数で渡す。

#### その他のエージェント

`SKILL.md` をシステムプロンプトに含め、API呼び出しにはツール実行機能（shell, HTTP等）を使用する。

## API 一覧（早見表）

### データ取得（GET・認証不要）

| アクション | 用途 |
|-----------|------|
| `workers` | ワーカー一覧 |
| `worker_detail` | ワーカー詳細 |
| `lines` | ライン一覧 |
| `line_detail` | ライン詳細 |
| `gantt` | 期間別ガントチャート |
| `daily` | 日別配置・充足・欠勤 |
| `worker_schedule` | 個人スケジュール |
| `health` | ヘルスチェック |

### 操作実行（POST・apiKey必須）

| アクション | 用途 |
|-----------|------|
| `updateAssignment` | 配置更新（キャンセル時カレンダー自動削除） |
| `createCalendarEvent` | カレンダーイベント作成 |
| `logProposal` | 提案登録 |
| `logAbsence` | 欠勤/休暇ログ記録 |
| `getNewEmails` | 欠勤メール取得 |
| `getResponseEmails` | 打診返信メール取得 |
| `getWorkerRequestEmails` | 勤務希望メール取得（有給・シフト変更・曜日変更等） |
| `getAllUnprocessedEmails` | 全未処理メール取得 |
| `markEmailProcessed` | メール処理済みマーク |
| `sendInquiryEmail` | 出勤打診メール送信/下書き |
| `sendGmail` | 汎用メール送信 |
| `sendDiscordMessage` | Discord通知（通常/緊急） |
| `updateWorkerNotes` | ワーカーメモ追記 |
| `updateWorkerAvailability` | 勤務可能日変更 |
| `requestDaysOff` | 希望休登録（自動キャンセル付き） |
| `updateLineInfo` | ライン情報更新（生産能力等） |
| `runAutoShiftPlanner` | 30日先シフト自動生成（日付指定可） |
| `syncCalendarChanges` | カレンダー変更をスプレッドシートに同期（削除→cancelled、時間変更→shift更新） |
| `getSettings` | 現在の設定値を一括取得 |
| `updateSettings` | 設定値を更新（ON/OFF切替） |

## ライセンス

MIT License

## 変更履歴

- **v23** — メール分類ルール明確化（availableDays未更新の事故防止、AI判断基準の明文化）
- **v22** — エージェントテスト・フィードバック反映（POST検証ルール必須化、データ記録先ルール、時間帯重複防止）
- **v21** — カレンダー→スプレッドシート双方向同期（削除→自動キャンセル、時間変更→shift更新、syncCalendarChanges API、Discord通知）
- **v20** — カスタムメニュー + getSettings/updateSettings API + 設定のScript Property化
- **v19** — 5件のバグ修正（dataラッパー両対応、subject自動生成、embedsサニタイズ、メール重複防止、skillName修正）+ ポーリングルーチン整備
- **v18** — ワーカー勤務希望メール取得API（有給申請・シフト変更・曜日変更の自動検知、ラベル+キーワード両対応）
- **v17** — 自動シフト生成（30日先を毎日自動配置、Discord通知、日付指定対応、土日・重複スキップ）
- **v16** — ライン生産能力管理（capacityTable, minWorkers, maxWorkers, flexibleStaffing, metadata）
- **v15** — 全メール取得API、希望休システム、勤務可能日変更API
- **v14** — リマインドメール（22:00トリガー）、ワーカー学習メモ
- **v13** — 打診メール自動送信/下書き切替、出勤打診返信メール検知
- **v12** — 欠勤対応3案フロー（代替手配/縮小運転/社員投入）
- **v11** — Discord緊急チャンネル対応
- **v10** — 配置キャンセル時のカレンダー自動削除
- **v9** — カレンダートリガーの不要通知削除
