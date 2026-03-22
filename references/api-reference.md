# GAS Web App API リファレンス

シフト管理エージェントの全APIエンドポイント詳細仕様。

## 接続方法

Base URL: `https://script.google.com/macros/s/{DEPLOY_ID}/exec`

### GET リクエスト
```bash
curl -sL "${GAS_URL}?action=workers&status=active"
```

### パラメータ構造
`data` ラッパーあり・なし両方に対応（v19〜）:
```json
// どちらでも動作する
{"action":"...","apiKey":"...","data":{"foo":"bar"}}
{"action":"...","apiKey":"...","foo":"bar"}
```

### POST リクエスト（2段階パターン）
GAS Web App は POST に 302 リダイレクトを返し、body が失われる。必ず2段階で呼ぶ：

```bash
# Stage 1: リダイレクトURLを取得
REDIRECT_URL=$(curl -s --max-time 30 -o /dev/null -w '%{redirect_url}' \
  -H "Content-Type: application/json" \
  -X POST "${GAS_URL}" \
  -d '{"action":"...", "apiKey":"...", "data":{...}}')

# Stage 2: 実データを取得
curl -sL --max-time 60 "$REDIRECT_URL"
```

### 認証
- GET エンドポイント: 認証不要
- POST エンドポイント（エージェント用）: `apiKey` パラメータ必須
- POST エンドポイント（管理用）: 一部は認証不要

## GET エンドポイント

### ワーカー一覧
```
GET ?action=workers&status=active
```
| パラメータ | 必須 | 説明 |
|-----------|------|------|
| status | 任意 | active / inactive / on_leave |

レスポンス:
```json
{
  "success": true,
  "data": [
    {
      "id": "W001", "name": "田中太郎", "email": "tanaka@factory.local",
      "employmentType": "正社員", "availableDays": "月,火,水,木,金",
      "maxHoursPerWeek": 40, "status": "active",
      "reminderEnabled": "true", "notes": "班長資格あり",
      "skills": [
        { "skillName": "組立", "level": 5, "certified": true }
      ]
    }
  ]
}
```

### ワーカー詳細
```
GET ?action=worker_detail&workerId=W001
```
→ スキル詳細、直近配置履歴、稼働サマリーを含む

### ライン一覧
```
GET ?action=lines&status=active
```
レスポンス:
```json
{
  "success": true,
  "data": [
    {
      "id": "LINE-A", "name": "組立ライン第1", "area": "第一工場",
      "requiredWorkers": 3, "minWorkers": 2, "maxWorkers": 4,
      "capacityTable": "{\"2\":50,\"3\":100,\"4\":120}",
      "requiredSkills": "組立,溶接", "priority": 2,
      "operatingHours": "08:00-17:00", "status": "active",
      "flexibleStaffing": "true",
      "notes": "主力製品Xの組立工程",
      "metadata": "{\"product\":\"製品X\",\"deliveryPriority\":\"high\"}"
    }
  ]
}
```

### ライン詳細
```
GET ?action=line_detail&lineId=LINE-A
```

### ガントチャートデータ
```
GET ?action=gantt&from=2026-03-16&to=2026-03-20
```
| パラメータ | 必須 | デフォルト |
|-----------|------|-----------|
| from | 任意 | 今日 |
| to | 任意 | 今日+6日 |

レスポンス:
```json
{
  "success": true,
  "data": {
    "fromDate": "2026-03-16", "toDate": "2026-03-20",
    "days": [
      {
        "date": "2026-03-16", "weekday": "月",
        "lines": [
          {
            "lineId": "LINE-A", "lineName": "組立ライン第1",
            "requiredWorkers": 3,
            "workers": [
              { "workerId": "W001", "workerName": "田中太郎",
                "shift": "morning", "status": "confirmed" }
            ],
            "isCovered": true
          }
        ]
      }
    ],
    "workers": [...]
  }
}
```

### 日別配置
```
GET ?action=daily&date=2026-03-16
```
レスポンス:
```json
{
  "success": true,
  "data": {
    "date": "2026-03-16", "weekday": "月",
    "assignments": [...],
    "coverage": [
      { "lineId": "LINE-A", "lineName": "組立ライン第1",
        "required": 3, "assigned": 2, "shortage": 1, "isCovered": false }
    ],
    "absences": [
      { "id": "AB001", "workerName": "鈴木一郎",
        "type": "absence", "reason": "体調不良", "status": "resolved" }
    ]
  }
}
```

### ワーカースケジュール
```
GET ?action=worker_schedule&workerId=W001&from=2026-03-16&to=2026-04-15
```

### 確認待ち一覧
```
GET ?action=confirmations&type=pending
```

### 監査ログ
```
GET ?action=audit_logs&limit=50
```

### ヘルスチェック
```
GET ?action=health
```

## POST エンドポイント（apiKey必須）

### runAutoShiftPlanner — 30日先シフト自動生成
```json
{
  "action": "runAutoShiftPlanner", "apiKey": "...",
  "data": { "date": "2026-04-20" }
}
```
- `data.date` 省略時は30日先を自動計算
- 土日は自動スキップ、既存配置がある日もスキップ
- ライン優先度順にスキルマッチで配置（正社員→パート→派遣の優先順）
- カレンダーイベント自動作成
- Discord に配置結果 + 警告を通知

レスポンス:
```json
{ "success": true, "message": "自動シフト生成を実行しました (対象: 2026-04-20)" }
```

### updateAssignment — 配置更新
```json
{
  "action": "updateAssignment", "apiKey": "...",
  "data": {
    "assignmentId": "A001",
    "status": "confirmed",
    "workerId": "W002", "workerName": "佐藤花子"
  }
}
```
**注意**: `data.status` で直接指定（`data.updates.status` ではない）
**自動処理**: `status` を `cancelled` にすると紐づくカレンダーイベントも自動削除

### createCalendarEvent — カレンダーイベント作成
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
**重要**: `title` フィールドは必須

シフト時間帯:
| shift | 時間 | カレンダー色 |
|-------|------|-------------|
| morning | 6:00-14:00 | 青 (CYAN) |
| afternoon | 14:00-22:00 | 黄 (BANANA) |
| night | 22:00-翌6:00 | 紫 (GRAPE) |

`eventType: "absence"` の場合は終日イベント（0:00-23:59）

### logProposal — 提案登録
```json
{
  "action": "logProposal", "apiKey": "...",
  "data": {
    "type": "daily_assignment",
    "triggerType": "manual",
    "summary": "翌週シフト配置案",
    "proposalJson": { "assignments": [...] }
  }
}
```

### logAbsence — 欠勤ログ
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

### getNewEmails — 欠勤メール取得
```json
{ "action": "getNewEmails", "apiKey": "..." }
```
→ `shift-absence` ラベルのメールを取得

### getResponseEmails — 打診返信メール取得
```json
{ "action": "getResponseEmails", "apiKey": "..." }
```
→ `shift-response` ラベルのメールを取得

### getAllUnprocessedEmails — 全未処理メール取得
```json
{
  "action": "getAllUnprocessedEmails", "apiKey": "...",
  "data": { "hoursBack": 24 }
}
```
→ 全受信メールを取得、AI側で分類

### getWorkerRequestEmails — ワーカー勤務希望メール取得
```json
{ "action": "getWorkerRequestEmails", "apiKey": "..." }
```
`shift-worker-request` ラベル + キーワードフォールバックで検索。
有給申請、希望休、シフト変更、曜日変更、介護・通院等の勤務関連メールを取得。

レスポンス:
```json
{
  "success": true,
  "workerRequests": [
    {
      "messageId": "msg-xxxx",
      "from": "田中太郎 <tanaka@factory.local>",
      "to": "shift-agent@factory.local",
      "subject": "4月25日に有給を取りたいです",
      "body": "お疲れ様です。田中です。\n4月25日に有給を使いたいのですが...",
      "date": "2026-03-21T08:30:00.000Z",
      "isRead": false,
      "labels": ["shift-worker-request"]
    }
  ]
}
```

AIエージェントはメール本文を読み、内容に応じて以下のAPIを呼ぶ：
- 「4/25に有給を使いたい」 → `requestDaysOff`
- 「5月から木曜出勤不可」 → `updateWorkerAvailability`
- その他メモ・注意事項 → `updateWorkerNotes`

### markEmailProcessed — メール処理済みマーク
```json
{
  "action": "markEmailProcessed", "apiKey": "...",
  "data": { "messageId": "msg-xxxx" }
}
```

### sendInquiryEmail — 出勤打診メール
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
    "body": "急な欠員のため出勤をお願いできないでしょうか。"
  }
}
```
- `subject` 省略時は `【出勤打診】{date} {lineName}` を自動生成
- `AUTO_SEND_INQUIRY=true` で送信、`false` で下書き保存

### sendGmail — 汎用メール送信
```json
{
  "action": "sendGmail", "apiKey": "...",
  "data": {
    "to": "worker@example.com",
    "subject": "件名",
    "body": "本文",
    "htmlBody": "<p>HTML本文（任意）</p>"
  }
}
```

### sendDiscordMessage — Discord通知
```json
{
  "action": "sendDiscordMessage", "apiKey": "...",
  "data": {
    "content": "テキスト",
    "urgent": false,
    "embeds": [{
      "title": "タイトル",
      "description": "内容",
      "color": 3447003
    }]
  }
}
```
**注意**: `embeds` は `data` 直下に配置（`data.payload.embeds` ではない）
**urgent**: `true` で `DISCORD_URGENT_WEBHOOK_URL` に送信

### updateWorkerNotes — ワーカーメモ追記
```json
{
  "action": "updateWorkerNotes", "apiKey": "...",
  "data": {
    "workerId": "W003",
    "note": "冬場は欠勤リスクが高い"
  }
}
```
→ `[YYYY-MM-DD] メモ` 形式で notes に追記

### updateWorkerAvailability — 勤務可能日変更
```json
{
  "action": "updateWorkerAvailability", "apiKey": "...",
  "data": {
    "workerId": "W006",
    "availableDays": "火",
    "reason": "木曜は出られなくなった"
  }
}
```
→ スプレッドシート更新 + notes追記 + Discord報告

### requestDaysOff — 希望休登録
```json
{
  "action": "requestDaysOff", "apiKey": "...",
  "data": {
    "workerId": "W001",
    "dates": ["2026-04-20", "2026-04-25"],
    "reason": "私用"
  }
}
```
→ absence_logs に planned_leave 記録 + 既存配置キャンセル + カレンダー削除 + Discord報告

### updateLineInfo — ライン情報更新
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
      "metadata": "{\"product\":\"製品X\"}"
    }
  }
}
```

## POST エンドポイント（apiKey不要）

### create_worker — ワーカー新規登録
```json
{
  "action": "create_worker",
  "name": "新人太郎", "email": "shinjin@example.com",
  "employmentType": "正社員",
  "availableDays": "月,火,水,木,金",
  "maxHoursPerWeek": 40,
  "reminderEnabled": "true",
  "skills": [{ "skillName": "組立", "level": 3, "certified": false }]
}
```

### create_line — ライン新規登録
```json
{
  "action": "create_line",
  "name": "新ライン", "area": "第2工場",
  "requiredWorkers": 3, "minWorkers": 2, "maxWorkers": 4,
  "capacityTable": "{\"2\":50,\"3\":100,\"4\":120}",
  "requiredSkills": "組立,検査",
  "priority": 3, "operatingHours": "08:00-17:00",
  "flexibleStaffing": "true"
}
```

### sync_calendar — カレンダー一括同期
```json
{ "action": "sync_calendar", "data": { "date": "2026-03-16" } }
```
