/**
 * 設定定数
 * すべての設定は Script Properties から取得可能。
 * Script Properties に値がない場合はデフォルト値を使用する。
 */

/** Script Properties から値を取得、なければデフォルト値 */
function getProperty(key: string, defaultValue: string = ""): string {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty(key) ?? defaultValue;
}

/** Script Properties に値を設定 */
function setProperty(key: string, value: string): void {
  PropertiesService.getScriptProperties().setProperty(key, value);
}

// ── スプレッドシート ──
/** マスタデータ用スプレッドシートID */
function getMasterSpreadsheetId(): string {
  return getProperty("MASTER_SPREADSHEET_ID");
}

/** シフト管理用スプレッドシートID */
function getShiftSpreadsheetId(): string {
  return getProperty("SHIFT_SPREADSHEET_ID");
}

// ── シート名定数 ──
const SHEET_NAMES = {
  WORKERS: "workers",
  LINES: "lines",
  WORKER_SKILLS: "worker_skills",
  DAILY_ASSIGNMENTS: "daily_assignments",
  ABSENCE_LOGS: "absence_logs",
  PROPOSAL_LOGS: "proposal_logs",
  APPROVAL_LOGS: "approval_logs",
  WORKER_DRAFTS: "worker_drafts",
  LINE_DRAFTS: "line_drafts",
  CONFIRMATION_QUEUE: "confirmation_queue",
  AUDIT_LOGS: "audit_logs",
} as const;

// ── カレンダー ──
/** シフト管理用カレンダーID */
function getShiftCalendarId(): string {
  return getProperty("SHIFT_CALENDAR_ID");
}

/** 管理者カレンダーID */
function getManagerCalendarId(): string {
  return getProperty("MANAGER_CALENDAR_ID");
}

// ── Discord ──
/** Discord Webhook URL (通常通知) */
function getDiscordWebhookUrl(): string {
  return getProperty("DISCORD_WEBHOOK_URL");
}

/** Discord Webhook URL (緊急通知) */
function getDiscordUrgentWebhookUrl(): string {
  return getProperty("DISCORD_URGENT_WEBHOOK_URL", getDiscordWebhookUrl());
}

// ── Agent API (VPS → GAS 認証) ──
/** VPS上のOpenClawエージェントからのリクエスト認証用APIキー */
function getAgentApiKey(): string {
  return getProperty("AGENT_API_KEY");
}

// ── Gmail ──
/** 欠勤メール検索ラベル */
function getAbsenceMailLabel(): string {
  return getProperty("ABSENCE_MAIL_LABEL", "shift-absence");
}

/** 出勤打診の返信メール検索ラベル */
function getResponseMailLabel(): string {
  return getProperty("RESPONSE_MAIL_LABEL", "shift-response");
}

/** ワーカーからの勤務希望メール検索ラベル */
function getWorkerRequestMailLabel(): string {
  return getProperty("WORKER_REQUEST_MAIL_LABEL", "shift-worker-request");
}

/** 送信元メールアドレス（管理者） */
function getManagerEmail(): string {
  return getProperty("MANAGER_EMAIL");
}

// ── エージェント動作設定 ──
/** 出勤打診メールの自動送信（true=即送信, false=下書きのみ） */
function isAutoSendInquiryEnabled(): boolean {
  return getProperty("AUTO_SEND_INQUIRY", "false") === "true";
}

/** 自動シフト生成の有効/無効（エージェントのrunAutoShiftPlannerが参照） */
function isAutoShiftPlannerEnabled(): boolean {
  return getProperty("AUTO_SHIFT_PLANNER_ENABLED", "true") === "true";
}

/** リマインドメールの有効/無効 */
function isReminderMailEnabled(): boolean {
  return getProperty("REMINDER_MAIL_ENABLED", "true") === "true";
}

// ── その他 ──
/** デバッグモード */
function isDebugMode(): boolean {
  return getProperty("DEBUG_MODE", "false") === "true";
}

/** ログレベル */
function getLogLevel(): string {
  return getProperty("LOG_LEVEL", "INFO");
}

/** Web App のベースURL（デプロイ後に設定） */
function getWebAppBaseUrl(): string {
  return getProperty("WEB_APP_BASE_URL", ScriptApp.getService().getUrl());
}

// カスタムメニューはスプレッドシートのバインドスクリプトで実装
// → assets/spreadsheet-menu.gs を参照
// バインドスクリプトから getSettings / updateSettings API を呼んで設定を変更する
