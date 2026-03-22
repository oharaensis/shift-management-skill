# 製造現場シフト管理スキル

**シフト管理者を、毎日の調整業務から解放する。**

製造現場のシフト管理を支援するAIエージェント向けスキルパッケージです。  
メール、スプレッドシート、Googleカレンダー、Discord を連携し、欠勤対応や勤務希望処理、通知、更新を一気通貫で自動化します。

## デモ動画

[デモ動画を見る](https://youtu.be/pnU3xciDBAw)

---

## これは何をしてくれるスキルか

このスキルは、製造現場のシフト管理で発生する連絡・確認・更新・通知を、AIエージェントで自動化するためのスキルパッケージです。

単にシフト表を作るだけではなく、現場で起こるイベントを起点に、複数のツールをまたいだ処理をつなげます。

たとえば、作業員から欠勤メールが届くと、エージェントが内容を検知し、影響のあるシフトを確認し、Discord への通知、代替候補への打診、スプレッドシート更新、Googleカレンダー反映までを一連の流れとして支援します。

さらに、管理者が残した備考や現場で得た知見を蓄積し、次回以降の判断に活かせる設計にしています。  
**対応して終わるのではなく、運用しながら現場に馴染み、育っていくシフト管理エージェント**です。

---

## 解決したい課題

製造現場のシフト管理では、次のような負担が日常的に発生します。

- 急な欠勤連絡への対応
- 希望休や勤務変更の反映
- 代替要員の確認と打診
- シフト表、カレンダー、通知内容の二重更新
- 管理者個人の経験に依存した判断
- 後から見返しにくい運用履歴

この作品は、そうした業務を **人手の前後工程ごと自動化でつなぐ** ことを目指しています。

---

## この作品のポイント

### 1. 現場イベントを起点に動くエージェント
欠勤や勤務変更などの出来事をメールから検知し、必要な処理を自動で開始します。

### 2. ツールをまたいだ処理を一気通貫で自動化
Gmail、スプレッドシート、Googleカレンダー、Discord を連携し、確認・通知・更新をまとめて実行します。

### 3. 非エンジニアでも設定しやすい
マスタ管理はスプレッドシートで行い、通知設定や自動送信の ON/OFF もカスタムメニューから切り替えられます。

### 4. 現場知見を蓄積できる
管理者が作業員の備考を残すことで、次回以降の判断や配置検討に活かせます。

### 5. 欠勤対応以外にも拡張できる
希望休、勤務変更、曜日変更など、現場で起こる他の依頼にも広げられる構成です。

---

## 主な機能

### 現場イベントの自動検知
- 欠勤連絡メールを検知して処理を開始
- 勤務変更や曜日変更、希望休などの申請メールを自動検知
- 打診メールへの返信も継続して追跡し、次の処理につなげる

### 欠勤対応の一気通貫自動化
- 欠勤内容を把握し、影響のあるシフトを確認
- Discord へ欠勤通知を送信
- 代替候補者へリカバリー依頼メールを自動送信
- 返信結果をもとに代替要員の反映処理へ進行
- スプレッドシート、Googleカレンダー、ガントチャートを更新

### 人が運用しやすい設定UI
- マスタ管理はスプレッドシートで実施
- 通知設定や自動送信の ON/OFF をカスタムメニューから変更可能
- コードを見なくても現場運用に合わせて設定を切り替えられる

### 現場知見の蓄積と学習
- 管理者が作業員ごとの備考を記録可能
- 現場で得た判断材料をスプレッドシートへ蓄積
- 次回以降の配置判断や対応に活用できる

### 拡張しやすい業務自動化基盤
- 欠勤対応だけでなく、希望休や勤務変更にも対応
- Google Workspace と Discord を組み合わせた運用に拡張可能
- 現場ごとのルールやフローに合わせて育てていける

---

## システム構成

このスキルは以下のコンポーネントで構成されます。

- **Google Apps Script (GAS)**  
  API ゲートウェイ / Web App

- **Google Spreadsheet ×2**  
  マスタデータ / シフトデータ保存

- **Google Calendar**  
  シフト配置と欠勤イベント管理

- **Gmail**  
  ワーカーへの通知 / 打診 / 申請受付

- **Discord Webhook ×2**  
  通常通知 / 緊急通知

---

## インストール方法

このスキルは、`SKILL.md` をAIエージェントに読み込ませ、Google Apps Script と Google Workspace を連携して利用します。

### 1. GAS Web App をデプロイ

1. Google Apps Script プロジェクトを作成します
2. バックエンドコードを配置します
3. Web App としてデプロイします
4. デプロイURLを控えます

### 2. Google Spreadsheet を準備

マスタ用スプレッドシートと、シフト用スプレッドシートを用意します。

#### マスタ用スプレッドシート

**workers シート**

```text
id | name | email | phone | employmentType | availableDays | maxHoursPerWeek | status | reminderEnabled | notes | createdAt | updatedAt
````

**lines シート**

```text
id | name | area | requiredWorkers | minWorkers | maxWorkers | capacityTable | requiredSkills | priority | operatingHours | status | flexibleStaffing | notes | metadata | createdAt | updatedAt
```

**worker_skills シート**

```text
workerId | skillName | level | certified | certifiedDate
```

必要に応じて以下も作成します。

* `worker_drafts`
* `line_drafts`

#### シフト用スプレッドシート

**daily_assignments シート**

```text
id | date | lineId | lineName | workerId | workerName | shift | status | proposalId | calendarEventId | createdAt | updatedAt
```

**absence_logs シート**

```text
id | workerId | workerName | date | reason | type | notifiedAt | source | emailMessageId | handledBy | proposalId | status | createdAt
```

そのほか、以下のシートを利用します。

* `proposal_logs`
* `approval_logs`
* `confirmation_queue`
* `audit_logs`

サンプルデータは `assets/` 配下の CSV を参照してください。

### 3. GAS Script Properties を設定

GAS のスクリプトプロパティに以下を設定します。

| プロパティ                        | 内容               |
| ---------------------------- | ---------------- |
| `MASTER_SPREADSHEET_ID`      | マスタ用スプレッドシートID   |
| `SHIFT_SPREADSHEET_ID`       | シフト用スプレッドシートID   |
| `SHIFT_CALENDAR_ID`          | シフトカレンダーID       |
| `MANAGER_EMAIL`              | 管理者メールアドレス       |
| `AGENT_API_KEY`              | API認証キー          |
| `DISCORD_WEBHOOK_URL`        | 通常通知用Webhook     |
| `DISCORD_URGENT_WEBHOOK_URL` | 緊急通知用Webhook     |
| `AUTO_SEND_INQUIRY`          | 打診メール自動送信のON/OFF |
| `AUTO_SHIFT_PLANNER_ENABLED` | 自動シフト生成のON/OFF   |
| `REMINDER_MAIL_ENABLED`      | リマインドメールのON/OFF  |

### 4. Gmail ラベルを設定

| ラベル名                   | 用途                   |
| ---------------------- | -------------------- |
| `shift-absence`        | 欠勤連絡メール              |
| `shift-response`       | 打診返信メール              |
| `shift-worker-request` | 有給申請 / 希望休 / 勤務変更メール |

### 5. カスタムメニューを設置

非エンジニアでも設定変更できるよう、スプレッドシートにカスタムメニューを追加できます。

1. マスタ用スプレッドシートを開きます
2. **拡張機能 → Apps Script** を開きます
3. `assets/spreadsheet-menu.gs` の内容を貼り付けます
4. `GAS_URL` と `API_KEY` を自分の環境に合わせて設定します
5. 保存後、スプレッドシートを再読み込みします
6. `⚙️ シフト管理設定` メニューが表示されれば完了です

### 6. GAS トリガーを設定

| トリガー       | 関数                      | スケジュール   |
| ---------- | ----------------------- | -------- |
| 欠勤メールラベル付与 | `labelNewAbsenceEmails` | 5分おき     |
| カレンダー変更検知  | `onCalendarChange`      | カレンダー更新時 |
| リマインドメール   | `reminderMailTrigger`   | 毎日 22:00 |

### 7. AIエージェントに組み込む

#### Claude Code の場合

`SKILL.md` を `~/.claude/skills/shift-management/SKILL.md` に配置し、`references/` フォルダも同じディレクトリに配置します。

#### OpenClaw の場合

`SKILL.md` をプロンプトとして読み込み、GAS URL と API Key を環境変数で渡します。

#### その他のエージェント

`SKILL.md` をシステムプロンプトとして利用し、HTTP や shell などのツール実行機能から API を呼び出します。

---

## どういう入力で呼ぶと、何が返るか

このスキルは、自然言語で依頼することで、シフト関連の取得・提案・更新を行います。

### 例1: 人員不足を確認する

**入力**

```text
来週のシフトで人が足りないラインを教えて
```

**返り値**

* 人員不足が発生している日付
* 対象ライン名
* 不足人数
* 影響度の高い箇所
* 補充候補や対応案

---

### 例2: 欠勤への対応を開始する

**入力**

```text
明日のAラインで田中さんが欠勤です。代替案を出してください
```

**返り値**

* 欠勤による影響分析
* 代替候補ワーカー
* ライン縮小運転案
* 社員投入案
* 管理者向け確認ポイント

---

### 例3: 希望休を反映する

**入力**

```text
佐藤さんの来週火曜の希望休を登録して、既存配置も調整して
```

**返り値**

* 希望休登録結果
* 影響を受ける既存配置
* 自動キャンセル結果
* 再配置候補
* 通知対象の整理

---

### 例4: 個人のシフトを確認する

**入力**

```text
今週の鈴木さんのシフトを見せて
```

**返り値**

* 対象期間の勤務予定
* 配属ライン
* 勤務時間帯
* 関連するカレンダー情報

---

### 例5: 勤務変更メールを処理する

**入力**

```text
勤務変更メールを確認して、必要ならシフトと通知を更新して
```

**返り値**

* 対象メールの判定結果
* 反映対象の勤務変更内容
* 更新されたスプレッドシート情報
* Discord 通知結果
* 管理者確認が必要な項目

---

## デモで見せている内容

このデモでは、次の流れを3分で紹介しています。

1. 製造現場におけるシフト管理の課題
2. スプレッドシート中心で設定しやすい運用
3. 欠勤メール検知から通知、代替打診、更新までの自動化
4. 備考記録による学習
5. 希望休や勤務変更への拡張性
6. 管理者負担を減らす全体像のまとめ

---

## API 一覧

### データ取得（GET）

* `workers`
* `worker_detail`
* `lines`
* `line_detail`
* `gantt`
* `daily`
* `worker_schedule`
* `health`

### 操作実行（POST）

* `updateAssignment`
* `createCalendarEvent`
* `logProposal`
* `logAbsence`
* `getNewEmails`
* `getResponseEmails`
* `getWorkerRequestEmails`
* `getAllUnprocessedEmails`
* `markEmailProcessed`
* `sendInquiryEmail`
* `sendGmail`
* `sendDiscordMessage`
* `updateWorkerNotes`
* `updateWorkerAvailability`
* `requestDaysOff`
* `updateLineInfo`
* `runAutoShiftPlanner`
* `syncCalendarChanges`
* `getSettings`
* `updateSettings`

詳細は `references/api-reference.md` を参照してください。

---

## ディレクトリ構成

```text
shift-management-skill/
├── SKILL.md                       # AIエージェントが読むスキル本体
├── README.md                      # 人間向けセットアップガイド
├── SETUP-GUIDE.md                 # エージェント管理者向け指示書
├── CHANGELOG.md                   # 変更履歴（v9〜v23）
├── gas/                           # GAS Web App ソースコード一式
│   ├── src/                       #   TypeScript ソース
│   ├── package.json
│   ├── tsconfig.json
│   └── .clasp.json.template
├── references/
│   ├── api-reference.md
│   ├── assignment-rules.md
│   ├── calendar-structure.md
│   └── absence-workflow.md
└── assets/
    ├── spreadsheet-menu.gs
    ├── worker_master.csv
    ├── line_master.csv
    ├── skill_master.csv
    ├── role_master.csv
    └── sample-api-response.json
```

## ライセンス

MIT License

```
