# CHANGELOG

## v23 — 2026-03-21 メール分類ルール明確化（事故防止）

### 背景
- ワーカーからの「火曜日と木曜日は入れなくなります」メールが `updateWorkerNotes`（メモ）として処理され、`availableDays` が更新されなかった
- 結果、出勤できない日にワーカーが自動配置される事故リスクが発生
- エージェント側でキーワード分類を廃止し、AI判断に切り替えた

### SKILL.md 変更
- **「メール受信時の判断ルール」セクションを追加** — 判断基準テーブル、事故防止の警告、判断のコツを明記
- 「入れない/不可/できない」→ `updateWorkerAvailability`（最重要）
- 「避けたい/配慮/なるべく」→ `updateWorkerNotes`（通常）
- **件名だけでなく本文を必ず読む**ことを明記（件名「シフト変更の件」でも本文は曜日変更の可能性）
- メモだけでは配置ロジックに反映されない旨の警告を複数箇所に追加

### エージェント側の対応（参考）
- `classify_worker_request` のキーワード分類ロジックを廃止
- メール本文をそのまま openclaw agent に渡し、SKILL.md のルールに従いAIが判断する方式に変更
- absence-handler.py は crontab 5分間隔で実行

---

## v22 — 2026-03-21 エージェントテスト・フィードバック反映

### SKILL.md 強化（エージェント側で発見された問題への対策）
- **POST 1段階実行の明示的禁止** — `curl -sL -X POST` はHTMLエラーページを返すが exit code 0 のため誤判定する
- **Stage 1+2 分割実行の禁止** — 別々の exec で実行すると二重書き込みが発生する
- **POST結果の検証ルール（必須）** — JSON確認、`success:true` 確認、HTML返却時のエラー報告
- **データ記録先ルール** — 製造現場データは全てスプレッドシートAPI経由。ローカルメモリへの記録を禁止

### 時間帯重複防止
- **autoShiftPlannerTrigger** — `assignedWorkerIds` を shift 別管理に変更。同一時間帯に別ラインへの二重配置を防止
- **assignment-rules.md** — Phase 1 に「同じ時間帯に既に別ラインに配置済みのワーカーを除外」を追加
- **制約条件チェックリスト** — 「同じ時間帯に別のラインに配置されていないか」を必須項目として追加

---

## v21 — 2026-03-21 カレンダー → スプレッドシート双方向同期

### 追加
- **カレンダー削除検知** — 人間がGoogleカレンダーのイベントを削除すると、スプレッドシートの配置が自動で `cancelled` になる
- **カレンダー時間変更検知** — イベントの時間帯を変更すると `shift`（morning/afternoon/night）が自動更新される
- **`syncCalendarChanges` API** — エージェントからも手動でカレンダー同期を実行可能
- **Discord通知** — カレンダー同期が発生するとDiscordに変更内容を報告

### 仕組み
- GASトリガー `onCalendarChange`（カレンダー更新時に自動発火）
- API `syncCalendarChanges`（エージェントから任意のタイミングで実行可能）
- 削除検知: `getEvents()` で実在イベントIDのセットを構築し、スプレッドシートの `calendarEventId` と突合。不在ならcancelled
  - **注意**: `getEventById()` はゴミ箱のイベントも返すため使用不可。`getEvents()` による突合方式を採用
- 時間変更検知: `getRecentCalendarChanges` で最近変更されたイベントの startHour からshiftを判定
- タイトル変更: ログ記録のみ（データ変更はしない）

### これにより
- 管理者がGoogleカレンダーで直接削除・時間変更できる
- 変更がガントチャートに自動反映される
- 「カレンダーは閲覧専用」から「カレンダーでも編集可能」に進化

---

## v20 — 2026-03-21 カスタムメニュー + 設定のScript Property化

### 追加
- **`getSettings` API** — 現在の設定値を一括取得
- **`updateSettings` API** — 設定値を更新（変更可能: AUTO_SEND_INQUIRY, AUTO_SHIFT_PLANNER_ENABLED, REMINDER_MAIL_ENABLED, DEBUG_MODE）
- **`AUTO_SHIFT_PLANNER_ENABLED`** Script Property（デフォルト: true）— `autoShiftPlannerTrigger` が参照
- **`REMINDER_MAIL_ENABLED`** Script Property（デフォルト: true）— `reminderMailTrigger` が参照
- **スプレッドシートカスタムメニュー**（`assets/spreadsheet-menu.gs`）
  - マスタ用スプレッドシートの「拡張機能 → Apps Script」にコードを貼り付けて使う
  - バインドスクリプトからメインGASの `getSettings`/`updateSettings` APIを呼ぶ方式
  - 非エンジニアの管理者がメニューからワンクリックで ON/OFF を切替可能
  - 📧 打診メール自動送信 / 📅 自動シフト生成 / 🔔 リマインドメール / 🐛 デバッグモード
  - 📋 現在の設定を一覧表示

### 設計意図
- Script Properties を直接編集しなくても、スプレッドシートのメニューから設定変更可能
- 再デプロイ不要、コード変更不要で ON/OFF を切り替えられる
- 「管理者が非エンジニアでも調整できる」を実現

---

## v19 — 2026-03-21 エージェントテストで発見された5件のバグ修正 + ポーリングルーチン整備

### 修正
1. **POST `data` ラッパー対応** — `flattenBodyData()` を追加。`{"data":{"assignmentId":"A001"}}` と `{"assignmentId":"A001"}` のどちらでも動作するように全エージェントAPIに適用
2. **sendInquiryEmail の subject 自動生成** — subject 省略時に `【出勤打診】{date} {lineName}` をデフォルト生成。`to` のみ必須に緩和
3. **Discord embeds 400エラー** — embed のサニタイズ処理を追加。color の数値強制変換、title/description の文字数制限、fields の空文字ガード
4. **markEmailProcessed の重複取得防止** — スター付与に加え、既読化 + ラベル除去の3重対策。全キーワードフォールバック検索に `-is:starred` を追加
5. **create_worker の skillName 空問題** — `skill.skillName` と `skill.name` の両方を読むように修正。`certified` フィールドも正しく保存

### ポーリングルーチン整備（SKILL.md）
- `getWorkerRequestEmails` をエージェントの常時ポーリング対象に追加
- 定期タスク（1日1回）とポーリング（60秒〜5分間隔）を明確に分離して記載
- 勤務希望メール検知→分類→API呼び出し→Discord通知の完全自動フローを文書化

---

## v18 — 2026-03-21 ワーカー勤務希望メール自動検知

### 追加
- **`getWorkerRequestEmails` API** — ワーカーからの有給申請・シフト変更・勤務可能日変更メールを自動検知
  - `shift-worker-request` Gmailラベルで検索
  - キーワードフォールバック: 有給, 希望休, 勤務変更, シフト変更, 曜日変更, 介護, 通院, 育児
  - レスポンスに `from`, `to`, `subject`, `body`, `labels` を含む
- **`WORKER_REQUEST_MAIL_LABEL`** Script Property 追加（デフォルト: `shift-worker-request`）

### 処理フロー
1. エージェントが `getWorkerRequestEmails` でメールを取得
2. AIがメール本文を読んで内容を分類
3. 有給・希望休 → `requestDaysOff` で自動登録
4. 曜日変更 → `updateWorkerAvailability` で自動更新
5. その他 → `updateWorkerNotes` でメモ追記
6. `markEmailProcessed` で処理済みマーク

### 両方式対応
- ラベル方式: `shift-worker-request` ラベル + Gmailフィルタ
- 専用メアド方式: `getAllUnprocessedEmails` でAIが全分類（ラベル不要）

---

## v17 — 2026-03-20 自動シフト生成（30日先）

### 追加
- **`autoShiftPlannerTrigger`** — 30日先の日付に対して自動でシフトを組む関数
  - ライン優先度順（priority昇順）にスキルマッチで配置
  - 正社員 → パート → 派遣 の優先順で候補選定
  - 希望休（planned_leave）を考慮して除外
  - 土日は自動スキップ、既存配置がある日もスキップ（重複防止）
  - Googleカレンダーにイベント自動作成
  - Discordに配置結果・警告・未配置ワーカーを通知
- **`runAutoShiftPlanner` API** — エージェントからAPI経由で実行（日付指定可）
  - `data.date` 省略時は30日先を自動計算
  - GASトリガーではなくAIエージェントの定期実行で発動する設計

### 設計意図
- 毎日5:00に実行することで常に30日先までシフトが埋まった状態を維持
- 管理者はDiscord通知を確認し、必要に応じて変更を指示するだけ
- スキルパッケージにも反映済み（SKILL.md, README.md, SETUP-GUIDE.md, api-reference.md）

---

## v16 — 2026-03-15 ライン生産能力テーブル + メタデータ拡張

### 追加
- **`updateLineInfo` API** — エージェントがライン情報を更新（生産能力・人員構成・メタデータ）
- **Line型の拡張フィールド：**
  - `minWorkers` — 最低必要人数（これ未満はライン停止）
  - `maxWorkers` — 最大配置可能人数
  - `capacityTable` — 人数→稼働率%のJSON（例: `{"2":30,"3":60,"4":80,"6":100}`）
  - `flexibleStaffing` — `true`=人数減でも稼働可、`false`=全員必須でないと動かない
  - `metadata` — 将来拡張用JSON（納期情報・材料入庫状況等を格納予定）

### 設計意図
- 「6人で100%、4人で60%」のような段階的な生産能力をエージェントが判断材料にできる
- 納期・材料入庫状況などの将来拡張は `metadata` フィールドで対応

---

## v15 — 2026-03-15 全メール取得API（エージェント専用メアド対応）

### 追加
- **`getAllUnprocessedEmails` API** — ラベル・キーワードに依存せず、受信トレイの未処理メールを全件取得。エージェント専用メールアドレスを設定すれば、AIが全メールを読んで「欠勤」「希望休」「打診返信」「勤務変更」等を自分で判断できる
- 返却データに `to`（宛先）、`isRead`（既読）、`labels`（ラベル一覧）を含み、従来のラベル方式との併用も可能

### メール処理の2方式
| 方式 | 概要 | 適用場面 |
|------|------|---------|
| ラベル方式 | `getNewEmails` / `getResponseEmails` でラベル別に取得 | 既存Gmail運用に追加する場合 |
| 専用メアド方式 | `getAllUnprocessedEmails` で全取得→AIが分類 | エージェント専用メアドを用意する場合 |

---

## v14 — 2026-03-15 希望休API

### 追加
- **`requestDaysOff` API** — 特定日の休み希望を登録（`planned_leave` として `absence_logs` に記録）
- 既に配置が入っている日に希望休が出た場合、配置キャンセル＋カレンダーイベント削除を自動実行
- Discord に報告（希望休日・キャンセルされた配置・人員不足の警告）
- ワーカーメモにも希望休申請履歴を自動追記

### 欠勤・休みの種別整理
| 種別 | type | API | Discord |
|------|------|-----|---------|
| 突発欠勤 | `absence` | `logAbsence` | 緊急チャンネル |
| 希望休 | `planned_leave` | `requestDaysOff` | 通常チャンネル |
| 勤務曜日変更 | — | `updateWorkerAvailability` | 通常チャンネル |

---

## v13 — 2026-03-15 リマインドメール + 勤務可能日変更API

### 追加
- **`reminderMailTrigger()`** — 毎日22時に翌日の勤務予定をワーカーにメール通知。`workers` シートの `reminderEnabled` 列が `true` のワーカーのみ対象。Discord報告なし
- **`updateWorkerAvailability` API** — パートさんの勤務可能日を変更（例: 火,木 → 火のみ）。スプレッドシート更新 + notes に変更履歴追記 + Discord報告
- **Worker型に `reminderEnabled` フィールド追加** — リマインドメール送信対象の制御用

---

## v12 — 2026-03-15 打診メール自動/下書き切替 + ワーカーメモAPI

### 追加
- **`sendInquiryEmail` API** — 出勤打診メールを自動送信 or 下書き作成（`AUTO_SEND_INQUIRY` 設定で切替）
- **`updateWorkerNotes` API** — エージェントがワーカーの傾向・注意事項をスプレッドシートに書き込み（日付付き追記）
- **Script Property `AUTO_SEND_INQUIRY`** — `true` で自動送信、`false`（デフォルト）で下書きのみ。GASのスクリプトプロパティで設定

### 変更
- 欠勤対応フローで管理者への3案提示と同時に候補者へ先行打診メールを送れるように設計変更

---

## v11 — 2026-03-15 出勤打診返信メール検索API

### 追加
- **`getResponseEmails` API** — `shift-response` ラベル付きメール（出勤打診への返信）を取得
- **`searchResponseEmails()` 関数** — ラベル検索 + 件名フォールバック（Re: 出勤打診 / 出勤可能 / 対応可能）
- **Script Property `RESPONSE_MAIL_LABEL`** — 返信メール検索ラベル（デフォルト: `shift-response`）

---

## v10 — 2026-03-15 配置キャンセル時のカレンダーイベント自動削除

### 修正
- **`agentUpdateAssignment`** — ステータスが `cancelled` に変更された時、対応するGoogleカレンダーイベントも自動削除するように修正
- 以前はスプレッドシートのステータスだけ変わり、カレンダーにイベントが残り続ける問題があった

---

## v9 — 2026-03-15 カレンダートリガーの不要通知削除

### 削除
- **カレンダー変更検出のDiscord通知** — API経由の変更でも「手動で変更された可能性があります」とノイズ通知が出る問題を解消。`calendarTrigger.ts` から `sendDiscordText()` 呼び出しを削除

---

## v8 — 2026-03-15 ガントチャートの段差表示修正

### 修正
- **Greedy Lane Assignment** — 日付が異なるブロック同士が不要に縦に積み重なる問題を修正。時間が実際にオーバーラップする場合のみ段差表示するアルゴリズムに変更

---

## v7 — 2026-03-15 シフト時間帯表示修正

### 修正
- **`getShiftStartHour` / `getShiftEndHour`** — マップキーが日本語（早番/遅番/夜勤）だったがデータは英語（morning/afternoon/night）で格納されているため不一致。英語キーに修正
  - morning: 6:00-14:00、afternoon: 14:00-22:00、night: 22:00-6:00

---

## v6 — 2026-03-15 ガントチャートビューワー大幅強化

### 追加
- **週表示デフォルト** — 今週月曜日を起点とした週表示で初期表示
- **「今日」ボタン** — ワンクリックで当日の週に移動
- **ワーカー色分け** — ハッシュベースの12色パレットで人物別に色分け
- **ライン行色分け** — 6色のパステルカラーでライン行を区別
- **シフト透過度** — 午前=不透明、午後=やや透過、夜勤=半透過で時間帯を視覚区別
- **アニメーション** — 配置追加（スライドイン+緑パルス）、削除（赤フェードアウト）、移動（青枠+スライド）
- **差分検出** — 前回データとの比較で変更箇所にアニメーション適用
- **変更ログパネル** — サイドバーに変更履歴を表示
- **60秒自動リフレッシュ**

### 修正
- **cancelled 配置のフィルタ** — `getGanttDataForUI` でステータスが `cancelled` の配置をガントチャートから除外

---

## v5 — 2026-03-15 Spreadsheet Date型自動変換対応

### 修正
- **`getSheetData()`** — GASがスプレッドシートの日付文字列を JavaScript Date オブジェクトに自動変換する問題に対応。`instanceof Date` チェックで `Utilities.formatDate()` を使い `yyyy-MM-dd` 形式に正規化
- 日付ベースのフィルタリング（`getAssignmentsByDate` 等）が正常動作するように

---

## v4 — 2026-03-15 カレンダーイベント作成時のスプレッドシート書き込み

### 修正
- **`agentCreateCalendarEvent`** — `eventType: "assignment"` でカレンダーイベントを作成した際、`daily_assignments` シートにも配置データを書き込むように修正。以前はカレンダーにのみ登録されスプレッドシートが空のままだった

---

## v3 — 2026-03-15 Discord通知の二系統化

### 追加
- **Discord緊急通知チャンネル** — `DISCORD_URGENT_WEBHOOK_URL` で緊急通知（欠勤対応等）を別チャンネルに送信
- `sendDiscordMessage(payload, urgent)` の `urgent` フラグで通常/緊急を切替

---

## v1-v2 — 2026-03-15 初期デプロイ + API動作確認

### 実施内容
- 全GAS APIエンドポイントの動作確認（GET 10種、POST 12種）
- サンプルシフトデータ投入（3/16-3/20、作業員10名×5ライン、午前/午後分割）
- 欠勤対応フローの手動テスト（W003 水曜欠勤シナリオ）
- メール→欠勤検知→対応のE2Eテスト
