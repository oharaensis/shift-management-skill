/**
 * スプレッドシートCRUDサービス
 * マスタデータとシフトデータの読み書きを担当
 */

// ── 型定義 ──

interface Worker {
  id: string;
  name: string;
  email: string;
  phone: string;
  employmentType: string;   // "正社員" | "パート" | "派遣"
  availableDays: string;    // "月,火,水,木,金" カンマ区切り
  maxHoursPerWeek: number;
  status: string;           // "active" | "inactive" | "on_leave"
  reminderEnabled: string;  // "true" | "false" — リマインドメール送信対象
  notes: string;
  createdAt: string;
  updatedAt: string;
}

interface Line {
  id: string;
  name: string;
  area: string;
  requiredWorkers: number;   // 最適人数（100%稼働）
  minWorkers: number;        // 最低必要人数（これ未満はライン停止）
  maxWorkers: number;        // 最大配置可能人数
  capacityTable: string;     // JSON: 人数→稼働率% 例: {"2":30,"3":50,"4":75,"5":90,"6":100}
  requiredSkills: string;    // カンマ区切り
  priority: number;          // 1=最高 5=最低
  operatingHours: string;    // "08:00-17:00"
  status: string;            // "active" | "inactive" | "maintenance"
  flexibleStaffing: string;  // "true"=人数減でも稼働可 / "false"=全員必須
  notes: string;
  metadata: string;          // JSON: 将来拡張用（納期情報・材料入庫状況等）
  createdAt: string;
  updatedAt: string;
}

interface WorkerSkill {
  workerId: string;
  skillName: string;
  level: number;   // 1-5
  certified: boolean;
  certifiedDate: string;
}

interface DailyAssignment {
  id: string;
  date: string;
  lineId: string;
  lineName: string;
  workerId: string;
  workerName: string;
  shift: string;        // "morning" | "afternoon" | "night"
  status: string;       // "draft" | "confirmed" | "completed" | "cancelled"
  proposalId: string;
  calendarEventId: string;
  assignmentType?: string;   // "通常配置" | "要確認" etc.
  reason?: string;           // 変更理由
  previousLineName?: string; // 変更前のライン名
  createdAt: string;
  updatedAt: string;
}

interface AbsenceLog {
  id: string;
  workerId: string;
  workerName: string;
  date: string;
  reason: string;
  type: string;         // "absence" | "tardiness" | "early_leave"
  notifiedAt: string;
  source: string;       // "email" | "phone" | "discord" | "manual"
  emailMessageId: string;
  handledBy: string;    // "agent" | "manager"
  proposalId: string;
  status: string;       // "received" | "processing" | "resolved"
  createdAt: string;
}

interface ProposalLog {
  id: string;
  type: string;           // "absence_cover" | "daily_assignment" | "rebalance"
  triggerType: string;    // "absence" | "heartbeat" | "manual"
  triggerId: string;
  proposalJson: string;
  status: string;         // "draft" | "pending" | "approved" | "rejected" | "expired"
  discordMessageId: string;
  approvedBy: string;
  approvedAt: string;
  createdAt: string;
}

interface ApprovalLog {
  id: string;
  proposalId: string;
  action: string;      // "approve" | "reject" | "modify"
  approvedBy: string;
  comment: string;
  createdAt: string;
}

interface WorkerDraft {
  id: string;
  data: string;        // JSON文字列
  status: string;      // "pending" | "confirmed" | "rejected"
  sessionId: string;
  createdAt: string;
  updatedAt: string;
}

interface LineDraft {
  id: string;
  data: string;        // JSON文字列
  status: string;      // "pending" | "confirmed" | "rejected"
  sessionId: string;
  createdAt: string;
  updatedAt: string;
}

interface ConfirmationQueueItem {
  id: string;
  type: string;         // "worker_draft" | "line_draft" | "assignment_proposal"
  referenceId: string;
  summary: string;
  status: string;       // "pending" | "approved" | "rejected"
  createdAt: string;
  resolvedAt: string;
  resolvedBy: string;
}

// ── ヘルパー関数 ──

/** マスタスプレッドシートを取得 */
function getMasterSpreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const id = getMasterSpreadsheetId();
  if (!id) throw new Error("MASTER_SPREADSHEET_ID が未設定です");
  return SpreadsheetApp.openById(id);
}

/** シフトスプレッドシートを取得 */
function getShiftSpreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const id = getShiftSpreadsheetId();
  if (!id) throw new Error("SHIFT_SPREADSHEET_ID が未設定です");
  return SpreadsheetApp.openById(id);
}

/** シートを取得（なければ作成） */
function getOrCreateSheet(
  ss: GoogleAppsScript.Spreadsheet.Spreadsheet,
  sheetName: string,
  headers?: string[],
  japaneseLabels?: string[]
): GoogleAppsScript.Spreadsheet.Sheet {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (headers && headers.length > 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      if (japaneseLabels && japaneseLabels.length > 0) {
        sheet.getRange(2, 1, 1, japaneseLabels.length).setValues([japaneseLabels]);
        sheet.getRange(2, 1, 1, japaneseLabels.length)
          .setFontColor("#888888")
          .setFontSize(9);
        sheet.setFrozenRows(2);
      } else {
        sheet.setFrozenRows(1);
      }
    }
  }
  return sheet;
}

/** シートの全データを辞書配列として取得（フリーズ行より下がデータ） */
function getSheetData(sheet: GoogleAppsScript.Spreadsheet.Sheet): Record<string, string>[] {
  const data = sheet.getDataRange().getValues();
  const frozenRows = sheet.getFrozenRows() || 1;
  if (data.length <= frozenRows) return [];
  const headers = data[0].map(String);

  return data.slice(frozenRows).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      const v = row[i];
      if (v instanceof Date) {
        const tz = Session.getScriptTimeZone();
        // 時間成分がある場合はISO形式、日付のみの場合はyyyy-MM-dd
        if (v.getHours() === 0 && v.getMinutes() === 0 && v.getSeconds() === 0) {
          obj[h] = Utilities.formatDate(v, tz, "yyyy-MM-dd");
        } else {
          obj[h] = Utilities.formatDate(v, tz, "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
        }
      } else {
        obj[h] = String(v ?? "");
      }
    });
    return obj;
  });
}

/** シートにレコードを追記 */
function appendRecord(sheet: GoogleAppsScript.Spreadsheet.Sheet, record: Record<string, string>): void {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const row = headers.map((h) => record[h] ?? "");
  sheet.appendRow(row);
}

/** 特定のIDでレコードを検索して行番号を返す (1-indexed, ヘッダー含む) */
function findRowByColumnValue(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  columnName: string,
  value: string
): number {
  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(String);
  const colIdx = headers.indexOf(columnName);
  if (colIdx === -1) return -1;

  const frozenRows = sheet.getFrozenRows() || 1;
  for (let i = frozenRows; i < data.length; i++) {
    if (String(data[i][colIdx]) === value) {
      return i + 1; // 1-indexed
    }
  }
  return -1;
}

/** 特定の行のレコードを更新 */
function updateRowByIndex(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  rowIndex: number,
  record: Record<string, string>
): void {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const row = headers.map((h) => record[h] ?? "");
  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
}

// ── Workers CRUD ──

const WORKER_HEADERS = [
  "id", "name", "email", "phone", "employmentType",
  "availableDays", "maxHoursPerWeek", "status", "reminderEnabled",
  "notes", "createdAt", "updatedAt",
];
const WORKER_LABELS_JA = [
  "ID", "氏名", "メール", "電話", "雇用形態",
  "勤務可能日", "週最大時間", "状態", "リマインド",
  "備考", "作成日時", "更新日時",
];

function getWorkersSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getMasterSpreadsheet(), SHEET_NAMES.WORKERS, WORKER_HEADERS, WORKER_LABELS_JA);
}

function getAllWorkers(): Worker[] {
  return getSheetData(getWorkersSheet()) as unknown as Worker[];
}

function getWorkerById(workerId: string): Worker | null {
  const workers = getAllWorkers();
  return workers.find((w) => w.id === workerId) ?? null;
}

function getActiveWorkers(): Worker[] {
  return getAllWorkers().filter((w) => w.status === "active");
}

function createWorker(worker: Worker): void {
  withScriptLock(() => {
    appendRecord(getWorkersSheet(), worker as unknown as Record<string, string>);
  });
}

function updateWorker(worker: Worker): void {
  withScriptLock(() => {
    const sheet = getWorkersSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", worker.id);
    if (rowIdx === -1) throw new Error(`Worker not found: ${worker.id}`);
    updateRowByIndex(sheet, rowIdx, worker as unknown as Record<string, string>);
  });
}

// ── Lines CRUD ──

const LINE_HEADERS = [
  "id", "name", "area", "requiredWorkers", "minWorkers",
  "maxWorkers", "capacityTable", "requiredSkills", "priority",
  "operatingHours", "status", "flexibleStaffing", "notes",
  "metadata", "createdAt", "updatedAt",
];
const LINE_LABELS_JA = [
  "ID", "ライン名", "エリア", "推奨人数", "最少人数",
  "最大人数", "稼働率テーブル", "必須スキル", "優先度",
  "稼働時間", "状態", "柔軟配置", "備考",
  "メタデータ", "作成日時", "更新日時",
];

function getLinesSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getMasterSpreadsheet(), SHEET_NAMES.LINES, LINE_HEADERS, LINE_LABELS_JA);
}

function getAllLines(): Line[] {
  return getSheetData(getLinesSheet()) as unknown as Line[];
}

function getLineById(lineId: string): Line | null {
  return getAllLines().find((l) => l.id === lineId) ?? null;
}

function getActiveLines(): Line[] {
  return getAllLines().filter((l) => l.status === "active");
}

function createLine(line: Line): void {
  withScriptLock(() => {
    appendRecord(getLinesSheet(), line as unknown as Record<string, string>);
  });
}

function updateLine(line: Line): void {
  withScriptLock(() => {
    const sheet = getLinesSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", line.id);
    if (rowIdx === -1) throw new Error(`Line not found: ${line.id}`);
    updateRowByIndex(sheet, rowIdx, line as unknown as Record<string, string>);
  });
}

// ── Worker Skills ──

const WORKER_SKILL_HEADERS = ["workerId", "skillName", "level", "certified", "certifiedDate"];
const WORKER_SKILL_LABELS_JA = ["ワーカーID", "スキル名", "レベル", "資格有無", "資格取得日"];

function getWorkerSkillsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getMasterSpreadsheet(), SHEET_NAMES.WORKER_SKILLS, WORKER_SKILL_HEADERS, WORKER_SKILL_LABELS_JA);
}

function getSkillsByWorkerId(workerId: string): WorkerSkill[] {
  return (getSheetData(getWorkerSkillsSheet()) as unknown as WorkerSkill[])
    .filter((s) => s.workerId === workerId);
}

function getWorkersBySkill(skillName: string): WorkerSkill[] {
  return (getSheetData(getWorkerSkillsSheet()) as unknown as WorkerSkill[])
    .filter((s) => s.skillName === skillName);
}

function addWorkerSkill(skill: WorkerSkill): void {
  withScriptLock(() => {
    appendRecord(getWorkerSkillsSheet(), skill as unknown as Record<string, string>);
  });
}

// ── Daily Assignments ──

const ASSIGNMENT_HEADERS = [
  "id", "date", "lineId", "lineName", "workerId", "workerName",
  "shift", "status", "proposalId", "calendarEventId",
  "createdAt", "updatedAt",
];
const ASSIGNMENT_LABELS_JA = [
  "ID", "日付", "ラインID", "ライン名", "ワーカーID", "ワーカー名",
  "シフト", "状態", "提案ID", "カレンダーID",
  "作成日時", "更新日時",
];

function getAssignmentsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getShiftSpreadsheet(), SHEET_NAMES.DAILY_ASSIGNMENTS, ASSIGNMENT_HEADERS, ASSIGNMENT_LABELS_JA);
}

function getAssignmentById(assignmentId: string): DailyAssignment | undefined {
  return (getSheetData(getAssignmentsSheet()) as unknown as DailyAssignment[])
    .find((a) => a.id === assignmentId);
}

function getAssignmentsByDate(date: string): DailyAssignment[] {
  return (getSheetData(getAssignmentsSheet()) as unknown as DailyAssignment[])
    .filter((a) => a.date === date);
}

function getAssignmentsByDateRange(fromDate: string, toDate: string): DailyAssignment[] {
  return (getSheetData(getAssignmentsSheet()) as unknown as DailyAssignment[])
    .filter((a) => a.date >= fromDate && a.date <= toDate);
}

function getAssignmentsByWorker(workerId: string, date?: string): DailyAssignment[] {
  let assignments = (getSheetData(getAssignmentsSheet()) as unknown as DailyAssignment[])
    .filter((a) => a.workerId === workerId);
  if (date) {
    assignments = assignments.filter((a) => a.date === date);
  }
  return assignments;
}

function createAssignment(assignment: DailyAssignment): void {
  withScriptLock(() => {
    appendRecord(getAssignmentsSheet(), assignment as unknown as Record<string, string>);
  });
}

function updateAssignment(assignment: DailyAssignment): void {
  withScriptLock(() => {
    const sheet = getAssignmentsSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", assignment.id);
    if (rowIdx === -1) throw new Error(`Assignment not found: ${assignment.id}`);
    updateRowByIndex(sheet, rowIdx, assignment as unknown as Record<string, string>);
  });
}

/** 配置のステータスのみ更新する */
function updateAssignmentStatus(assignmentId: string, status: string, actor: string): void {
  const assignment = getAssignmentById(assignmentId);
  if (!assignment) throw new Error(`Assignment not found: ${assignmentId}`);
  assignment.status = status;
  assignment.updatedAt = nowTimestamp();
  updateAssignment(assignment);
  writeAuditLog({
    action: "UPDATE_ASSIGNMENT_STATUS",
    actor,
    target: assignmentId,
    detail: `ステータス変更: ${status}`,
  });
}

/**
 * 日付範囲の配置データをガントチャート用に整形して返す
 * { date, lines: [{ lineId, lineName, workers: [{ workerId, workerName, shift }] }] }
 */
function getGanttData(fromDate: string, toDate: string): Record<string, unknown>[] {
  const assignments = getAssignmentsByDateRange(fromDate, toDate)
    .filter((a) => a.status !== "cancelled");
  const lines = getActiveLines();

  // 日付ごとにグループ化
  const dateMap: Record<string, DailyAssignment[]> = {};
  assignments.forEach((a) => {
    if (!dateMap[a.date]) dateMap[a.date] = [];
    dateMap[a.date].push(a);
  });

  const result: Record<string, unknown>[] = [];
  const current = parseDate(fromDate);
  const end = parseDate(toDate);

  while (current <= end) {
    const dateStr = toDateString(current);
    const dayAssignments = dateMap[dateStr] ?? [];

    const lineData = lines.map((line) => {
      const lineWorkers = dayAssignments
        .filter((a) => a.lineId === line.id)
        .map((a) => ({
          workerId: a.workerId,
          workerName: a.workerName,
          shift: a.shift,
          status: a.status,
        }));

      return {
        lineId: line.id,
        lineName: line.name,
        requiredWorkers: line.requiredWorkers,
        workers: lineWorkers,
        isCovered: lineWorkers.length >= Number(line.requiredWorkers),
      };
    });

    result.push({
      date: dateStr,
      weekday: getJapaneseWeekday(current),
      lines: lineData,
    });

    current.setDate(current.getDate() + 1);
  }

  return result;
}

// ── Absence Logs ──

const ABSENCE_LOG_HEADERS = [
  "id", "workerId", "workerName", "date", "reason", "type",
  "notifiedAt", "source", "emailMessageId", "handledBy",
  "proposalId", "status", "createdAt",
];
const ABSENCE_LOG_LABELS_JA = [
  "ID", "ワーカーID", "ワーカー名", "日付", "理由", "種別",
  "通知日時", "連絡元", "メールID", "対応者",
  "提案ID", "状態", "作成日時",
];

function getAbsenceLogsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getShiftSpreadsheet(), SHEET_NAMES.ABSENCE_LOGS, ABSENCE_LOG_HEADERS, ABSENCE_LOG_LABELS_JA);
}

function createAbsenceLog(log: AbsenceLog): void {
  withScriptLock(() => {
    appendRecord(getAbsenceLogsSheet(), log as unknown as Record<string, string>);
  });
}

function updateAbsenceLog(log: AbsenceLog): void {
  withScriptLock(() => {
    const sheet = getAbsenceLogsSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", log.id);
    if (rowIdx === -1) throw new Error(`AbsenceLog not found: ${log.id}`);
    updateRowByIndex(sheet, rowIdx, log as unknown as Record<string, string>);
  });
}

function getAbsenceLogsByDate(date: string): AbsenceLog[] {
  return (getSheetData(getAbsenceLogsSheet()) as unknown as AbsenceLog[])
    .filter((l) => l.date === date);
}

// ── Proposal Logs ──

const PROPOSAL_LOG_HEADERS = [
  "id", "type", "triggerType", "triggerId", "proposalJson",
  "status", "discordMessageId", "approvedBy", "approvedAt", "createdAt",
];
const PROPOSAL_LOG_LABELS_JA = [
  "ID", "種別", "トリガー種別", "トリガーID", "提案JSON",
  "状態", "DiscordメッセージID", "承認者", "承認日時", "作成日時",
];

function getProposalLogsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getShiftSpreadsheet(), SHEET_NAMES.PROPOSAL_LOGS, PROPOSAL_LOG_HEADERS, PROPOSAL_LOG_LABELS_JA);
}

function createProposalLog(log: ProposalLog): void {
  withScriptLock(() => {
    appendRecord(getProposalLogsSheet(), log as unknown as Record<string, string>);
  });
}

function updateProposalLog(log: ProposalLog): void {
  withScriptLock(() => {
    const sheet = getProposalLogsSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", log.id);
    if (rowIdx === -1) throw new Error(`ProposalLog not found: ${log.id}`);
    updateRowByIndex(sheet, rowIdx, log as unknown as Record<string, string>);
  });
}

function getPendingProposals(): ProposalLog[] {
  return (getSheetData(getProposalLogsSheet()) as unknown as ProposalLog[])
    .filter((p) => p.status === "pending");
}

function getProposalById(proposalId: string): ProposalLog | null {
  return (getSheetData(getProposalLogsSheet()) as unknown as ProposalLog[])
    .find((p) => p.id === proposalId) ?? null;
}

// ── Approval Logs ──

const APPROVAL_LOG_HEADERS = ["id", "proposalId", "action", "approvedBy", "comment", "createdAt"];
const APPROVAL_LOG_LABELS_JA = ["ID", "提案ID", "アクション", "承認者", "コメント", "作成日時"];

function getApprovalLogsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getShiftSpreadsheet(), SHEET_NAMES.APPROVAL_LOGS, APPROVAL_LOG_HEADERS, APPROVAL_LOG_LABELS_JA);
}

function createApprovalLog(log: ApprovalLog): void {
  withScriptLock(() => {
    appendRecord(getApprovalLogsSheet(), log as unknown as Record<string, string>);
  });
}

// ── Worker Drafts ──

const WORKER_DRAFT_HEADERS = ["id", "data", "status", "sessionId", "createdAt", "updatedAt"];
const WORKER_DRAFT_LABELS_JA = ["ID", "データ", "状態", "セッションID", "作成日時", "更新日時"];

function getWorkerDraftsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getMasterSpreadsheet(), SHEET_NAMES.WORKER_DRAFTS, WORKER_DRAFT_HEADERS, WORKER_DRAFT_LABELS_JA);
}

function createWorkerDraft(draft: WorkerDraft): void {
  withScriptLock(() => {
    appendRecord(getWorkerDraftsSheet(), draft as unknown as Record<string, string>);
  });
}

function getWorkerDraftById(draftId: string): WorkerDraft | null {
  return (getSheetData(getWorkerDraftsSheet()) as unknown as WorkerDraft[])
    .find((d) => d.id === draftId) ?? null;
}

function updateWorkerDraft(draft: WorkerDraft): void {
  withScriptLock(() => {
    const sheet = getWorkerDraftsSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", draft.id);
    if (rowIdx === -1) throw new Error(`WorkerDraft not found: ${draft.id}`);
    updateRowByIndex(sheet, rowIdx, draft as unknown as Record<string, string>);
  });
}

function getPendingWorkerDrafts(): WorkerDraft[] {
  return (getSheetData(getWorkerDraftsSheet()) as unknown as WorkerDraft[])
    .filter((d) => d.status === "pending");
}

// ── Line Drafts ──

const LINE_DRAFT_HEADERS = ["id", "data", "status", "sessionId", "createdAt", "updatedAt"];
const LINE_DRAFT_LABELS_JA = ["ID", "データ", "状態", "セッションID", "作成日時", "更新日時"];

function getLineDraftsSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getMasterSpreadsheet(), SHEET_NAMES.LINE_DRAFTS, LINE_DRAFT_HEADERS, LINE_DRAFT_LABELS_JA);
}

function createLineDraft(draft: LineDraft): void {
  withScriptLock(() => {
    appendRecord(getLineDraftsSheet(), draft as unknown as Record<string, string>);
  });
}

function getLineDraftById(draftId: string): LineDraft | null {
  return (getSheetData(getLineDraftsSheet()) as unknown as LineDraft[])
    .find((d) => d.id === draftId) ?? null;
}

function updateLineDraft(draft: LineDraft): void {
  withScriptLock(() => {
    const sheet = getLineDraftsSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", draft.id);
    if (rowIdx === -1) throw new Error(`LineDraft not found: ${draft.id}`);
    updateRowByIndex(sheet, rowIdx, draft as unknown as Record<string, string>);
  });
}

function getPendingLineDrafts(): LineDraft[] {
  return (getSheetData(getLineDraftsSheet()) as unknown as LineDraft[])
    .filter((d) => d.status === "pending");
}

// ── Confirmation Queue ──

const CONFIRMATION_QUEUE_HEADERS = [
  "id", "type", "referenceId", "summary", "status",
  "createdAt", "resolvedAt", "resolvedBy",
];
const CONFIRMATION_QUEUE_LABELS_JA = [
  "ID", "種別", "参照ID", "概要", "状態",
  "作成日時", "解決日時", "解決者",
];

function getConfirmationQueueSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  return getOrCreateSheet(getShiftSpreadsheet(), SHEET_NAMES.CONFIRMATION_QUEUE, CONFIRMATION_QUEUE_HEADERS, CONFIRMATION_QUEUE_LABELS_JA);
}

function createConfirmationQueueItem(item: ConfirmationQueueItem): void {
  withScriptLock(() => {
    appendRecord(getConfirmationQueueSheet(), item as unknown as Record<string, string>);
  });
}

function getPendingConfirmations(): ConfirmationQueueItem[] {
  return (getSheetData(getConfirmationQueueSheet()) as unknown as ConfirmationQueueItem[])
    .filter((c) => c.status === "pending");
}

function updateConfirmationQueueItem(item: ConfirmationQueueItem): void {
  withScriptLock(() => {
    const sheet = getConfirmationQueueSheet();
    const rowIdx = findRowByColumnValue(sheet, "id", item.id);
    if (rowIdx === -1) throw new Error(`ConfirmationQueueItem not found: ${item.id}`);
    updateRowByIndex(sheet, rowIdx, item as unknown as Record<string, string>);
  });
}
