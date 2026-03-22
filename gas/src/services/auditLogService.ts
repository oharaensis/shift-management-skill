/**
 * 監査ログサービス
 * エージェントの全アクション・判断を記録し、透明性を確保する
 */

interface AuditLogEntry {
  action: string;     // アクション種別
  actor: string;      // 実行者 ("agent" | "manager" | ユーザー名)
  target: string;     // 対象 (ワーカーID, ラインID, etc.)
  detail: string;     // 詳細説明
}

const AUDIT_LOG_HEADERS = [
  "id", "timestamp", "action", "actor", "target", "detail",
];
const AUDIT_LOG_LABELS_JA = [
  "ID", "日時", "アクション", "実行者", "対象", "詳細",
];

function getAuditLogsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(
    getShiftSpreadsheet(),
    SHEET_NAMES.AUDIT_LOGS,
    AUDIT_LOG_HEADERS,
    AUDIT_LOG_LABELS_JA
  );
}

/** 監査ログを書き込む */
function writeAuditLog(entry: AuditLogEntry): void {
  try {
    const sheet = getAuditLogsSheet();
    const record: Record<string, string> = {
      id: generateLogId(),
      timestamp: nowTimestamp(),
      action: entry.action,
      actor: entry.actor,
      target: entry.target,
      detail: entry.detail.substring(0, 1000), // 最大1000文字
    };
    appendRecord(sheet, record);
  } catch (e) {
    // 監査ログ自体のエラーで本処理を止めないよう例外を握りつぶす
    Logger.log(`監査ログ書き込みエラー: ${(e as Error).message}`);
  }
}

/** 直近の監査ログを取得 */
function getRecentAuditLogs(limit: number = 50): Record<string, string>[] {
  const sheet = getAuditLogsSheet();
  const data = getSheetData(sheet);
  return data.slice(-limit).reverse();
}

/** 特定アクションの監査ログを取得 */
function getAuditLogsByAction(action: string, limit: number = 20): Record<string, string>[] {
  const data = getSheetData(getAuditLogsSheet());
  return data.filter((d) => d.action === action).slice(-limit).reverse();
}

/** 特定対象の監査ログを取得 */
function getAuditLogsByTarget(target: string, limit: number = 20): Record<string, string>[] {
  const data = getSheetData(getAuditLogsSheet());
  return data.filter((d) => d.target === target).slice(-limit).reverse();
}
