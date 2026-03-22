---
name: shift-management
description: |
  製造現場のシフト管理を包括的に支援するスキル。週次シフト計画、欠勤対応、
  人員配置最適化、カバレッジ分析、ワーカー管理、ライン生産能力管理を行う。
  GAS Web App APIを通じてGoogle Workspace（Spreadsheet・Calendar・Gmail）と
  連携し、Discord通知で管理者にレポートする。
  「シフト」「配置」「人員配置」「来週のシフト」「翌週」「ライン配置」「勤務表」
  「シフト表」「当番」「ローテーション」「週間計画」「欠勤」「欠勤対応」「代替」
  「人手不足」「人員不足」「カバレッジ」「穴」「出勤確認」「カレンダー確認」
  「希望休」「リマインド」「勤務変更」「ライン情報」「生産能力」「稼働率」
  「応援」「シフトチェック」「人員チェック」「自動シフト」「30日先」などのキーワードで発動。
  シフトや配置に関する相談があれば積極的に使うこと。
---

# 製造現場シフト管理スキル

製造現場の管理者を支援する包括的なシフト管理スキル。
週次シフト計画、自動シフト生成、欠勤対応、人員配置最適化、ワーカー学習、ライン生産能力管理を一元的に行う。

## システム構成

```
┌─────────────┐     POST/GET      ┌─────────────────┐
│  AIエージェント │ ◄──────────────► │  GAS Web App    │
│ (このスキル)   │                  │  (APIゲートウェイ) │
└─────────────┘                    └───────┬─────────┘
                                          │
                    ┌─────────────────────┼─────────────────────┐
                    │                     │                     │
              ┌─────▼─────┐        ┌──────▼──────┐      ┌──────▼──────┐
              │ Spreadsheet │        │  Calendar   │      │   Gmail     │
              │ (マスタ/シフト) │       │ (シフト予定)  │      │ (通知/打診)  │
              └────────────┘        └─────────────┘      └─────────────┘
                                                                │
                                                          ┌─────▼─────┐
                                                          │  Discord   │
                                                          │ (管理者通知) │
                                                          └───────────┘
```

- **GAS Web App**: Google Workspace へのゲートウェイ（全API集約）
- **データ保存先**: Google Spreadsheet（マスタデータ + シフトデータ）
- **カレンダー**: Google Calendar（シフト配置・欠勤イベント）
- **メール**: Gmail（ワーカーへの連絡・打診・リマインド）
- **通知**: Discord Webhook（管理者への報告・緊急通知）

## 接続設定

初回利用時にユーザーに以下を確認する：

| 設定項目 | 説明 |
|---------|------|
| GAS Web App URL | `https://script.google.com/macros/s/{DEPLOY_ID}/exec` |
| API Key | エージェント認証キー（GAS Script Properties の `AGENT_API_KEY`） |

## API呼び出し方法

### GET リクエスト
```bash
curl -sL "${GAS_URL}?action=workers&status=active"
```

### POST リクエスト（2段階パターン — 必須）

GAS Web App はPOSTに302リダイレクトを返す。**必ず以下の2段階パターンで実行すること。**

```bash
# Stage 1 + Stage 2 を一括実行（この形式を使うこと）
REDIRECT_URL=$(curl -s --max-time 30 -o /dev/null -w '%{redirect_url}' \
  -H "Content-Type: application/json" \
  -X POST "${GAS_URL}" \
  -d '{"action":"updateAssignment","apiKey":"...","assignmentId":"A001","status":"cancelled"}')
RESULT=$(curl -sL --max-time 60 "$REDIRECT_URL")
echo "$RESULT"
```

### 禁止事項（厳守）

| 禁止 | 理由 |
|------|------|
| `curl -sL -X POST` での1段階実行 | 302リダイレクトでPOST bodyが消え、HTMLエラーページが返る。curl自体はexit code 0なので「成功」と誤判定する |
| Stage 1 と Stage 2 を別々の exec で実行 | Stage 1 の時点でGAS側の処理が走り、二重書き込みになる |
| レスポンス未確認で「記録しました」と報告 | 実際には書き込まれていない可能性がある |
| 製造現場データをローカルメモリに記録 | 全てスプレッドシートAPI経由で記録すること |

### POST結果の検証ルール（必須）

POSTリクエストの後、必ず以下を確認すること：

1. レスポンスがJSON形式であること（HTMLが返っていないか確認）
2. `"success": true` が含まれていること
3. 失敗時（`"success": false`）はエラー内容をユーザーに報告
4. HTMLレスポンスの場合は「API呼び出しに失敗しました」と報告

```bash
# 検証例
if echo "$RESULT" | grep -q '"success":true'; then
  echo "成功"
else
  echo "失敗: $RESULT"
fi
```

### データ記録先ルール

- 製造現場のデータ（ワーカー、配置、欠勤、メモ等）は**全てスプレッドシートAPI経由**で記録する
- ローカルファイル（memory/等）への記録は**禁止** — スプレッドシートが唯一の正（Single Source of Truth）
- ワーカーの学習メモ → `updateWorkerNotes` API
- 勤務変更 → `updateWorkerAvailability` API
- 希望休 → `requestDaysOff` API

### パラメータ構造

`data` ラッパーあり・なし両方に対応（v19〜）：
```json
// どちらでも動作する
{"action":"updateAssignment","apiKey":"...","data":{"assignmentId":"A001","status":"cancelled"}}
{"action":"updateAssignment","apiKey":"...","assignmentId":"A001","status":"cancelled"}
```

---

## 機能一覧

### A. 自動シフト生成（30日先）

毎日定期実行して30日先のシフトを自動生成する機能。AIエージェントの定期実行で発動する。

#### API呼び出し
```json
POST { "action": "runAutoShiftPlanner", "apiKey": "...", "data": { "date": "2026-04-20" } }
```
- `data.date` 省略時は30日先の日付を自動計算
- 土日は自動スキップ
- 既に配置がある日もスキップ（重複防止）

#### 自動配置ロジック
1. 対象日の曜日を判定、土日ならスキップ
2. 稼働中のライン一覧を優先度順（priority昇順）に取得
3. 勤務可能ワーカーを絞り込む（availableDays + 希望休チェック）
4. ライン毎にスキルマッチする候補を選定（正社員→パート→派遣の優先順）
5. requiredWorkers 分を配置し、スプレッドシートに登録
6. Googleカレンダーにイベント作成
7. Discord に配置結果と警告（minWorkers未達など）を通知

#### Discord通知の内容
- 配置一覧（ライン名 + ワーカー名）
- 警告事項（人員不足ライン、稼働率、flexibleStaffing=false のリスク）
- 未配置ワーカー一覧
- 緑色embed（警告なし）/ オレンジ色embed（警告あり）

#### 定期実行の設定
AIエージェント側で毎日1回（推奨: 早朝5:00）実行するように設定する。
GASのトリガーではなく、エージェントのスケジューラーから `runAutoShiftPlanner` を呼ぶ。

### B. 手動シフト計画

翌週のシフトを組むメイン機能。詳細は `references/assignment-rules.md` 参照。

#### ワークフロー

1. **情報収集** — API でワーカー・ライン・現在の配置を取得
2. **制約確認** — 勤務可能日、スキル、週最大時間、希望休を確認
3. **配置案生成** — 4フェーズアルゴリズムで最適化
4. **出力** — テキスト形式で曜日別配置表を提示
5. **API登録** — 承認後にスプレッドシート・カレンダーに登録

#### 配置アルゴリズム（4フェーズ）

| Phase | 目的 | 重要度 |
|-------|------|--------|
| 1. 必須配置 | 各ラインの最少人数確保 | 必須 |
| 2. 出荷対応 | 出荷日のライン人員増強 | 重要 |
| 3. 材料調整 | 材料未着ラインの休止・振替 | 調整 |
| 4. 負荷分散 | 特定ワーカーへの偏り是正 | 推奨 |

#### 出力フォーマット

```
【翌週シフト配置案: 2026/03/23 〜 2026/03/27】

■ 月曜日 (03/23)
  [組立ライン第1] 田中(組立), 山本(加工), 中村(溶接)
  [検査ライン]    佐藤(検査), 伊藤(検査), 鈴木(検査)
  [包装ライン]    高橋(包装), 渡辺(包装)
  [加工ライン]    山本(旋盤), 小林(フライス), 加藤(補助)
  [溶接ライン]    中村(TIG), 鈴木(MIG), 田中(応援)

■ 注意事項
  - 水曜: LINE-B 検査ライン出荷集中、flexibleStaffing=false のため全員必須
  - 金曜: 渡辺さん勤務不可（火曜のみ）
```

### C. カバレッジ分析

翌週のシフトに「穴」がないか検出する機能。

1. **データ収集** — ワーカー・ライン・現在配置を取得
2. **充足判定** — 各日×各ラインの必要人数 vs 配置人数
3. **ギャップ検出** — 不足ライン・日を CRITICAL/WARNING で分類
4. **欠勤シミュレーション** — 各ワーカーが休んだ場合の影響を算出
5. **代替案提案** — スキルマッチングで候補を提示

#### 警告レベル

| レベル | 状況 |
|--------|------|
| CRITICAL | 最少人数(minWorkers)を下回るラインがある |
| WARNING | 推奨人数(requiredWorkers)を下回る、または出荷日に不足 |
| INFO | 材料入荷遅延リスク、負荷偏りの提案 |

### D. 欠勤対応フロー

欠勤メールを検知してから対応完了までの自動化フロー。

```
欠勤メール検知 → 影響分析 → 3案生成 → 管理者へDiscord提案
                                    ↓ (並行)
                              候補者へ打診メール送信
                                    ↓
                        管理者が案を選択（Discord返信）
                                    ↓
                        候補者の返信メール確認
                                    ↓
                    配置更新 + カレンダー更新 + Discord完了報告
```

#### 3つの対応案

| 案 | 内容 | 説明 |
|----|------|------|
| 1 | 代替要員の手配 | スキルマッチする候補にメールで打診 |
| 2 | 縮小運転 | ラインの稼働率を下げて対応（capacityTable参照） |
| 3 | 社員投入 | 正社員を応援として配置 |

### E. ワーカー管理

| 機能 | API | 説明 |
|------|-----|------|
| 学習メモ記録 | `updateWorkerNotes` | エージェントがワーカーの特性をメモ |
| 勤務可能日変更 | `updateWorkerAvailability` | パートの曜日変更に対応 |
| 希望休登録 | `requestDaysOff` | 休暇申請＋既存配置の自動キャンセル |
| リマインドメール | `reminderMailTrigger` | 前日22時に翌日シフトをメール通知 |

### F. ライン生産能力管理

| 機能 | API | 説明 |
|------|-----|------|
| 生産能力更新 | `updateLineInfo` | capacityTable、minWorkers、maxWorkers等の更新 |
| メタデータ管理 | `updateLineInfo` | 納期・材料状況などの将来拡張データ |

---

## API リファレンス

### GET エンドポイント（認証不要）

| アクション | パラメータ | 説明 |
|-----------|-----------|------|
| `workers` | `status=active` | ワーカー一覧 |
| `worker_detail` | `workerId=W001` | ワーカー詳細（スキル・配置履歴・稼働サマリー） |
| `lines` | `status=active` | ライン一覧 |
| `line_detail` | `lineId=LINE-A` | ライン詳細 |
| `gantt` | `from=YYYY-MM-DD&to=YYYY-MM-DD` | ガントチャートデータ |
| `daily` | `date=YYYY-MM-DD` | 日別配置（assignments + coverage + absences） |
| `worker_schedule` | `workerId=W001&from=...&to=...` | 個人スケジュール |
| `confirmations` | `type=pending` | 確認待ち一覧 |
| `audit_logs` | `limit=50` | 監査ログ |
| `health` | なし | ヘルスチェック |

### POST エンドポイント（apiKey 必須）

#### 自動シフト生成

**runAutoShiftPlanner** — 30日先のシフトを自動生成（日付指定可）
```json
{
  "action": "runAutoShiftPlanner", "apiKey": "...",
  "data": { "date": "2026-04-20" }
}
```
- `data.date` 省略時は30日先を自動計算
- 土日スキップ、既存配置がある日もスキップ
- 配置結果をDiscordに自動通知

#### 配置・カレンダー操作

**updateAssignment** — 配置の更新（ステータス変更時にカレンダーも自動削除）
```json
{
  "action": "updateAssignment", "apiKey": "...",
  "data": {
    "assignmentId": "A001",
    "status": "confirmed",
    "workerId": "W002", "workerName": "佐藤花子",
    "lineId": "LINE-B", "lineName": "検査ライン",
    "shift": "morning"
  }
}
```
- `assignmentId` 必須。その他は変更したいフィールドのみ
- `status` を `cancelled` にすると紐づくカレンダーイベントも自動削除

**createCalendarEvent** — カレンダーイベント作成
```json
{
  "action": "createCalendarEvent", "apiKey": "...",
  "data": {
    "title": "[組立ライン第1] 田中太郎",
    "date": "2026-03-16",
    "eventType": "assignment",
    "shift": "morning",
    "assignmentId": "A001",
    "lineId": "LINE-A", "lineName": "組立ライン第1",
    "workerId": "W001", "workerName": "田中太郎"
  }
}
```
- `eventType`: `assignment`（シフト時間帯別）or `absence`（終日）
- シフト時間: morning=6:00-14:00, afternoon=14:00-22:00, night=22:00-翌6:00
- **双方向同期**: カレンダーでイベントを削除→配置が自動cancelled、時間変更→shift自動更新

**syncCalendarChanges** — カレンダー変更をスプレッドシートに同期
```json
{ "action": "syncCalendarChanges", "apiKey": "..." }
```
- カレンダーで削除されたイベント → スプレッドシートの配置を `cancelled` に
- カレンダーで時間変更されたイベント → `shift` を自動更新
- GASトリガー `onCalendarChange` でも自動実行されるが、エージェントから任意に呼ぶことも可能
- 人間がカレンダーで変更した後に呼ぶと、欠員検知→代替提案に繋げられる

**sync_calendar** — カレンダー一括同期（apiKey不要）
```json
{ "action": "sync_calendar", "data": { "date": "2026-03-16" } }
```

#### 提案・ログ

**logProposal** — 配置提案の登録
```json
{
  "action": "logProposal", "apiKey": "...",
  "data": {
    "type": "daily_assignment",
    "triggerType": "manual",
    "summary": "翌週シフト配置案（3/23〜3/27）",
    "proposalJson": {
      "assignments": [
        { "date": "2026-03-23", "lineId": "LINE-A", "lineName": "組立ライン第1",
          "workerId": "W001", "workerName": "田中太郎", "shift": "morning" }
      ]
    }
  }
}
```

**logAbsence** — 欠勤ログ記録
```json
{
  "action": "logAbsence", "apiKey": "...",
  "data": {
    "workerId": "W001", "workerName": "田中太郎",
    "date": "2026-03-16", "reason": "体調不良",
    "type": "absence", "source": "email", "status": "received"
  }
}
```
- `type`: `absence`（急な欠勤）or `planned_leave`（希望休）

#### メール操作

**getNewEmails** — 欠勤メール取得（shift-absence ラベル）
```json
{ "action": "getNewEmails", "apiKey": "..." }
```

**getResponseEmails** — 打診返信メール取得（shift-response ラベル）
```json
{ "action": "getResponseEmails", "apiKey": "..." }
```

**getAllUnprocessedEmails** — 全未処理メール取得（専用メアド方式）
```json
{ "action": "getAllUnprocessedEmails", "apiKey": "...", "data": { "hoursBack": 24 } }
```
→ AI側で内容を分類して処理する方式

**getWorkerRequestEmails** — ワーカーからの勤務希望メール取得（有給・シフト変更・曜日変更等）
```json
{ "action": "getWorkerRequestEmails", "apiKey": "..." }
```
→ `shift-worker-request` ラベル + キーワードフォールバックで検索
→ レスポンスに `from`, `to`, `subject`, `body`, `labels` を含む

AIエージェントはメール本文を読んで判断する。キーワード分類ではなく、**文意を理解して適切なAPIを選ぶこと。**

#### メール受信時の判断ルール（重要）

| メールの意図 | 判断基準 | 呼ぶAPI | 重要度 |
|------------|---------|---------|--------|
| 曜日が変わる | 「入れない」「入れなくなる」「不可」「出勤できない」＋曜日 | `updateWorkerAvailability` | **最重要** |
| 特定日の休み | 「有給」「休みたい」「希望休」＋日付 | `requestDaysOff` | **最重要** |
| 配慮の依頼 | 「避けてほしい」「配慮」「なるべく」 | `updateWorkerNotes` | 通常 |

**事故防止の警告:**
- 「火曜日と木曜日は入れなくなります」→ これは **`updateWorkerAvailability`** で `availableDays` を更新しなければならない
- `updateWorkerNotes`（メモ）だけで済ませると、**出勤できない日にワーカーが自動配置される事故が起きる**
- 迷ったら `updateWorkerAvailability` を優先すること。メモだけでは配置ロジックに反映されない

**判断のコツ:**
- 「入れない」「不可」「できない」→ 確定的な制約 → `updateWorkerAvailability`
- 「避けたい」「なるべく」「配慮」→ 希望レベル → `updateWorkerNotes`
- 件名だけでなく本文を必ず読むこと（件名が「シフト変更の件」でも本文は曜日変更の可能性あり）

**markEmailProcessed** — メール処理済みマーク
```json
{ "action": "markEmailProcessed", "apiKey": "...", "data": { "messageId": "..." } }
```

**sendInquiryEmail** — 出勤打診メール送信/下書き
```json
{
  "action": "sendInquiryEmail", "apiKey": "...",
  "data": {
    "to": "nakamura@factory.local",
    "subject": "【出勤打診】2026-03-16 組立ライン第1",
    "workerName": "中村さくら",
    "date": "2026-03-16",
    "lineName": "組立ライン第1",
    "shift": "morning",
    "body": "急な欠員が出たため、出勤をお願いできないでしょうか。"
  }
}
```
- `subject` 省略時は `【出勤打診】{date} {lineName}` を自動生成
- GAS側の `AUTO_SEND_INQUIRY` プロパティで自動送信/下書き保存を切替

**sendGmail** — 汎用メール送信
```json
{
  "action": "sendGmail", "apiKey": "...",
  "data": {
    "to": "worker@example.com",
    "subject": "シフト変更のお知らせ",
    "body": "本文テキスト"
  }
}
```

#### Discord通知

**sendDiscordMessage** — Discord メッセージ送信
```json
{
  "action": "sendDiscordMessage", "apiKey": "...",
  "data": {
    "content": "テキストメッセージ",
    "urgent": false,
    "embeds": [{
      "title": "タイトル",
      "description": "内容",
      "color": 3447003
    }]
  }
}
```
- `urgent: true` で緊急チャンネル（DISCORD_URGENT_WEBHOOK_URL）に送信
- `embeds` はトップレベルの `data` 直下に置くこと（`data.payload.embeds` ではない）

#### ワーカー管理

**updateWorkerNotes** — ワーカーメモ追記
```json
{
  "action": "updateWorkerNotes", "apiKey": "...",
  "data": {
    "workerId": "W003",
    "note": "冬場は子供の体調不良で急な欠勤リスクあり。緊急ラインには極力入れないこと"
  }
}
```
→ `[YYYY-MM-DD] メモ内容` の形式で notes に追記される

**updateWorkerAvailability** — 勤務可能日変更
```json
{
  "action": "updateWorkerAvailability", "apiKey": "...",
  "data": {
    "workerId": "W006",
    "availableDays": "火",
    "reason": "家庭の事情で木曜は出られなくなった"
  }
}
```
→ スプレッドシート更新 + notes追記 + Discord報告

**requestDaysOff** — 希望休登録
```json
{
  "action": "requestDaysOff", "apiKey": "...",
  "data": {
    "workerId": "W001",
    "dates": ["2026-04-20", "2026-04-25", "2026-04-26"],
    "reason": "私用"
  }
}
```
→ absence_logs に `planned_leave` 記録 + 既存配置の自動キャンセル + カレンダー削除 + Discord報告

#### ライン管理

**updateLineInfo** — ライン情報更新
```json
{
  "action": "updateLineInfo", "apiKey": "...",
  "data": {
    "lineId": "LINE-A",
    "updates": {
      "minWorkers": 2,
      "maxWorkers": 4,
      "capacityTable": "{\"2\":50,\"3\":100,\"4\":120}",
      "flexibleStaffing": "true",
      "metadata": "{\"product\":\"製品X\",\"deliveryPriority\":\"high\"}",
      "notes": "主力製品Xの組立工程"
    }
  }
}
```

#### 設定管理

**getSettings** — 現在の設定値を一括取得
```json
{ "action": "getSettings", "apiKey": "..." }
```
→ 全トグル設定・接続情報のステータスを返す

**updateSettings** — 設定値を更新
```json
{
  "action": "updateSettings", "apiKey": "...",
  "data": { "AUTO_SEND_INQUIRY": "true" }
}
```
変更可能なキー: `AUTO_SEND_INQUIRY`, `AUTO_SHIFT_PLANNER_ENABLED`, `REMINDER_MAIL_ENABLED`, `DEBUG_MODE`

### POST エンドポイント（apiKey 不要）

| アクション | 説明 |
|-----------|------|
| `create_worker` | ワーカー新規登録 |
| `create_line` | ライン新規登録 |
| `sync_calendar` | カレンダー一括同期 |

---

## データモデル

### Worker（ワーカー）

| フィールド | 型 | 説明 |
|-----------|------|------|
| id | string | ワーカーID (W001〜) |
| name | string | 氏名 |
| email | string | メールアドレス |
| phone | string | 電話番号 |
| employmentType | string | 正社員 / パート / 派遣 |
| availableDays | string | 勤務可能曜日（カンマ区切り: 月,火,水,木,金） |
| maxHoursPerWeek | number | 週最大勤務時間 |
| status | string | active / inactive / on_leave |
| reminderEnabled | string | "true" = リマインドメール送信対象 |
| notes | string | メモ（エージェントが学習内容を追記） |

### Line（製造ライン）

| フィールド | 型 | 説明 |
|-----------|------|------|
| id | string | ラインID (LINE-A〜) |
| name | string | ライン名 |
| area | string | エリア（第一工場等） |
| requiredWorkers | number | 推奨人数（100%稼働時） |
| minWorkers | number | 最少人数（これ未満はライン停止） |
| maxWorkers | number | 最大配置可能人数 |
| capacityTable | string | JSON: 人数→稼働率% 例: `{"2":50,"3":100,"4":120}` |
| requiredSkills | string | 必須スキル（カンマ区切り） |
| priority | number | 優先度（1=最高〜5） |
| operatingHours | string | 稼働時間帯 (08:00-17:00) |
| status | string | active / inactive |
| flexibleStaffing | string | "true"=人数減でも稼働可 / "false"=全員必須 |
| notes | string | 備考 |
| metadata | string | JSON: 将来拡張用（納期・材料状況等） |

### DailyAssignment（日別配置）

| フィールド | 型 | 説明 |
|-----------|------|------|
| id | string | 配置ID |
| date | string | 日付 (YYYY-MM-DD) |
| lineId / lineName | string | ライン |
| workerId / workerName | string | ワーカー |
| shift | string | morning(6-14) / afternoon(14-22) / night(22-06) |
| status | string | draft / confirmed / completed / cancelled |
| calendarEventId | string | Google Calendar イベントID |

### AbsenceLog（欠勤・休暇ログ）

| フィールド | 型 | 説明 |
|-----------|------|------|
| id | string | ログID |
| workerId / workerName | string | ワーカー |
| date | string | 対象日 |
| reason | string | 理由 |
| type | string | absence（急な欠勤）/ planned_leave（希望休） |
| source | string | email / chat / manual |
| status | string | received / resolved / cancelled |

---

## GAS Script Properties（環境設定）

| プロパティ | 用途 | デフォルト |
|-----------|------|-----------|
| MASTER_SPREADSHEET_ID | マスタデータのSpreadsheet ID | — |
| SHIFT_SPREADSHEET_ID | シフトデータのSpreadsheet ID | — |
| SHIFT_CALENDAR_ID | シフトカレンダーID | — |
| MANAGER_CALENDAR_ID | 管理者カレンダーID | — |
| AGENT_API_KEY | エージェント認証キー | — |
| MANAGER_EMAIL | 管理者メールアドレス | — |
| DISCORD_WEBHOOK_URL | 通常通知用Webhook | — |
| DISCORD_URGENT_WEBHOOK_URL | 緊急通知用Webhook | 通常URLにフォールバック |
| ABSENCE_MAIL_LABEL | 欠勤メールのGmailラベル | shift-absence |
| RESPONSE_MAIL_LABEL | 返信メールのGmailラベル | shift-response |
| WORKER_REQUEST_MAIL_LABEL | 勤務希望メールのGmailラベル | shift-worker-request |
| AUTO_SEND_INQUIRY | 打診メール自動送信 | false |
| AUTO_SHIFT_PLANNER_ENABLED | 自動シフト生成の有効/無効 | true |
| REMINDER_MAIL_ENABLED | リマインドメールの有効/無効 | true |
| DEBUG_MODE | デバッグモード | false |
| LOG_LEVEL | ログレベル | INFO |

---

## メール処理の2方式

### 方式1: ラベルベース（推奨）
- Gmailフィルタで以下のラベルを付与：
  - `shift-absence` — 欠勤連絡（`getNewEmails`）
  - `shift-response` — 打診返信（`getResponseEmails`）
  - `shift-worker-request` — 有給申請・シフト変更・曜日変更等（`getWorkerRequestEmails`）
- キーワード: 欠勤、休み、出勤可能、有給、希望休、勤務変更、介護、通院、曜日変更

### 方式2: 専用メアド方式
- エージェント専用メールアドレスを用意
- `getAllUnprocessedEmails` で全メール取得
- AI側で内容を分類（欠勤/返信/勤務変更/その他）
- ラベル設定不要

---

## 自律巡回スケジュール（参考）

VPSエージェントが以下のタイミングで自律的に動作する：

### 定期タスク（1日1回）

| 時刻 | 動作 | API |
|------|------|-----|
| 05:00 | **自動シフト生成**: 30日先のシフトを自動配置 | `runAutoShiftPlanner` |
| 05:30 | 朝確認: 当日シフト充足チェック、欠勤傾向分析 | `daily` (GET) |
| 17:00 | 翌日シフト予測・不足警告 | `daily` (GET) |
| 22:00 | リマインドメール送信 | GASトリガー `reminderMailTrigger` |
| 金曜 17:00 | 週次レビュー | `gantt` (GET) |

### ポーリング（60秒〜5分間隔で常時実行）

| チェック対象 | API | 検知後のアクション |
|------------|-----|-----------------|
| 欠勤メール | `getNewEmails` | → `logAbsence` → 3案生成 → Discord通知 |
| 打診返信メール | `getResponseEmails` | → 内容判断 → `updateAssignment` + `createCalendarEvent` |
| **勤務希望メール** | **`getWorkerRequestEmails`** | → 内容判断 → `requestDaysOff` or `updateWorkerAvailability` → Discord自動通知 |
| チャットメッセージ | `getChatMessages` | → 管理者の指示に応じて対応 |

**勤務希望メールの処理フロー:**
1. `getWorkerRequestEmails` でメール取得
2. メール本文をAIが読んで**文意から判断**（キーワード分類ではない）:
   - 「入れない」「不可」「できない」＋曜日 → `updateWorkerAvailability`（**必ず availableDays を更新**）
   - 「有給」「休みたい」「希望休」＋日付 → `requestDaysOff`（配置自動キャンセル + Discord通知）
   - 「避けたい」「配慮」「なるべく」 → `updateWorkerNotes`
3. `markEmailProcessed` で処理済みマーク
4. 結果をDiscordに報告

**注意**: メモ（`updateWorkerNotes`）だけでは配置ロジックに反映されない。曜日制約の変更は必ず `updateWorkerAvailability` を使うこと。

---

## 制約条件チェックリスト

配置案を生成したら必ず確認する：

| チェック項目 | 重要度 |
|------------|--------|
| 全ラインが minWorkers 以上か | 必須 |
| スキル不足のラインがないか | 必須 |
| availableDays を守っているか | 必須 |
| status=active のワーカーのみ配置しているか | 必須 |
| maxHoursPerWeek を超えていないか | 必須 |
| 希望休(planned_leave)の日に配置していないか | 必須 |
| flexibleStaffing=false のラインは全員揃っているか | 必須 |
| 同じ時間帯に別のラインに既に配置されていないか（時間帯重複禁止） | 必須 |
| 出荷日に該当ラインの人員が十分か | 重要 |
| capacityTable で稼働率を確認しているか | 重要 |
| ワーカーの notes に注意事項がないか | 重要 |
| 特定ワーカーへの負荷偏りがないか | 推奨 |

---

## トラブルシューティング

| 問題 | 原因 | 対処 |
|------|------|------|
| POST で空レスポンス | 302リダイレクト未対応 | 2段階curl を使用 |
| 認証エラー | apiKey が不正 | Script Properties の AGENT_API_KEY を確認 |
| Discord 400エラー | embeds の型不正 | GAS側でサニタイズ済み（v19）。color は数値、title/description は文字列長制限あり |
| 配置更新が反映されない | フィールド構造の間違い | `data.status` 直下に指定（`data.updates.status` ではない） |
| 同じメールが繰り返し取得される | markEmailProcessed が不完全だった | v19で修正済み（スター + 既読 + ラベル除去の3重対策） |
| create_worker の skillName が空 | skillName vs name の不一致 | v19で修正済み（`skillName` と `name` 両方を読む） |
| カレンダーイベント作成失敗 | title が未指定 | `data.title` を必ず含める |
| スプレッドシートの日付が化ける | GAS の Date 自動変換 | `instanceof Date` チェック + `Utilities.formatDate()` |
| clasp push 後に反映されない | exec URL はデプロイ版を使用 | `clasp deploy -i {deploymentId}` で再デプロイ |
