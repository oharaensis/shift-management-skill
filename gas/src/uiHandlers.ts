/**
 * UI ハンドラー
 * GAS HtmlService の HTML ページから google.script.run 経由で呼び出される関数群。
 * フロントエンドを GAS HtmlService に統合したことで、
 * 従来の REST API (doGet/doPost) とは別に、直接呼び出し可能な関数を提供する。
 */

// ══════════════════════════════════════════════════════════
// チャット
// ══════════════════════════════════════════════════════════

/**
 * チャットメッセージを処理して応答を返す
 * HTML UI から google.script.run.handleChatFromUI(message, sessionId) で呼ばれる
 */
function handleChatFromUI(
  message: string,
  sessionId: string | null
): { reply: string; sessionId: string } {
  const sid = sessionId || Utilities.getUuid();

  // チャットメッセージをスプレッドシートに記録（VPSエージェントがポーリングで取得する）
  try {
    const chatSheet = getChatMessagesSheet();
    chatSheet.appendRow([
      Utilities.getUuid(), // messageId
      sid,
      "user",
      message,
      nowTimestamp(),
      "pending", // status: VPSエージェントが処理する
    ]);
  } catch (e) {
    Logger.log("チャットメッセージ記録エラー: " + (e as Error).message);
  }

  // VPSエージェントが処理するまでの暫定応答
  // 実際にはVPSのOpenClawが非同期で応答を生成し、別途ポーリングで取得される
  return {
    reply: `承知しました。「${message}」について確認いたします。\n\nAIエージェントが処理中です。しばらくお待ちください。`,
    sessionId: sid,
  };
}

/**
 * セッションの応答を取得（VPSエージェントが書き込んだ応答をポーリング）
 */
function pollChatResponseFromUI(sessionId: string): { messages: Array<{ role: string; content: string; timestamp: string }> } | null {
  try {
    const chatSheet = getChatMessagesSheet();
    const data = chatSheet.getDataRange().getValues();
    const responses: Array<{ role: string; content: string; timestamp: string }> = [];

    for (let i = 1; i < data.length; i++) {
      if (data[i][1] === sessionId && data[i][2] === "assistant" && data[i][5] === "delivered") {
        responses.push({
          role: "assistant",
          content: String(data[i][3]),
          timestamp: String(data[i][4]),
        });
      }
    }

    return { messages: responses };
  } catch (e) {
    Logger.log("チャット応答ポーリングエラー: " + (e as Error).message);
    return null;
  }
}

// ══════════════════════════════════════════════════════════
// ガントチャート
// ══════════════════════════════════════════════════════════

/**
 * ガントチャートデータを取得
 * HTML UI から google.script.run.getGanttDataForUI(startDate, scale, lineIdsCsv) で呼ばれる
 */
function getGanttDataForUI(
  startDate: string,
  scale: string | number,
  lineIdsCsv: string | string[] | null
): Record<string, unknown> {
  try {
    const scaleDays: Record<string, number> = { "1日": 1, "3日": 3, "週": 7, "1": 1, "3": 3, "7": 7 };
    const scaleStr = String(scale);
    const days = scaleDays[scaleStr] || (typeof scale === "number" ? scale : 1);
    const endDate = toDateString(addDays(parseDate(startDate), days - 1));

    // スプレッドシートからデータ取得
    const assignments = getAssignmentsByDateRange(startDate, endDate);
    const lines = getActiveLines();
    const lineIds = Array.isArray(lineIdsCsv)
      ? lineIdsCsv
      : lineIdsCsv ? String(lineIdsCsv).split(",").filter(Boolean) : [];

    // ライン別にグループ化
    const rowMap: Record<string, { lineId: string; lineName: string; assignments: unknown[] }> = {};

    for (const line of lines) {
      if (lineIds.length > 0 && !lineIds.includes(line.id)) continue;
      rowMap[line.id] = {
        lineId: line.id,
        lineName: line.name,
        assignments: [],
      };
    }

    for (const a of assignments) {
      if (!rowMap[a.lineId]) continue;
      if (a.status === "cancelled") continue;
      rowMap[a.lineId].assignments.push({
        id: a.id,
        workerId: a.workerId,
        workerName: a.workerName,
        lineId: a.lineId,
        lineName: a.lineName,
        date: a.date,
        shiftSlot: a.shift,
        startHour: getShiftStartHour(a.shift),
        endHour: getShiftEndHour(a.shift),
        type: a.assignmentType ?? "通常配置",
        status: a.status,
        reason: a.reason ?? "",
      });
    }

    return {
      success: true,
      startDate,
      endDate,
      scale,
      rows: Object.values(rowMap),
    };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ══════════════════════════════════════════════════════════
// 確認画面
// ══════════════════════════════════════════════════════════

/**
 * 確認画面のデータを取得
 * HTML UI から google.script.run.getConfirmationDataForUI(targetDate) で呼ばれる
 */
function getConfirmationDataForUI(targetDate: string): Record<string, unknown> {
  try {
    const assignments = getAssignmentsByDate(targetDate);
    const lines = getActiveLines();
    const coverage = validateLineCoverage(targetDate);

    // 作業員単位の確認アイテム
    const workerItems = assignments.map((a) => ({
      workerId: a.workerId,
      workerName: a.workerName,
      lineName: a.lineName,
      shiftSlot: a.shift,
      date: a.date,
      assignmentType: a.assignmentType ?? "通常配置",
      status: a.status,
      previousLineName: a.previousLineName ?? "",
      reason: a.reason ?? "",
    }));

    // ライン単位の確認アイテム
    const lineItems = lines.map((line) => {
      const lineAssignments = assignments.filter((a) => a.lineId === line.id);
      const cov = coverage.find((c) => c.lineId === line.id);
      return {
        lineId: line.id,
        lineName: line.name,
        date: targetDate,
        currentCount: lineAssignments.length,
        requiredCount: cov?.required ?? line.minWorkers ?? 0,
        status: lineAssignments.some((a) => a.status === "changed") ? "changed" : "draft",
        workers: lineAssignments.map((a) => ({
          id: a.workerId,
          name: a.workerName,
          type: a.assignmentType ?? "通常配置",
        })),
      };
    });

    // サマリー集計
    const totalDraft = workerItems.filter((w) => w.status === "draft").length;
    const totalConfirmed = workerItems.filter((w) => w.status === "confirmed").length;
    const totalChanged = workerItems.filter((w) => w.status === "changed").length;
    const totalAttention = workerItems.filter((w) => w.assignmentType === "要確認").length;

    return {
      success: true,
      targetDate,
      workerItems,
      lineItems,
      summary: { totalDraft, totalConfirmed, totalChanged, totalAttention },
    };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * 承認/却下を送信
 * HTML UI から google.script.run.submitConfirmationFromUI(targetDate, approvedIds, rejectedIds) で呼ばれる
 */
function submitConfirmationFromUI(
  targetDate: string,
  approvedIds: string[],
  rejectedIds: string[]
): Record<string, unknown> {
  try {
    let approvedCount = 0;
    let rejectedCount = 0;

    // 承認処理
    for (const id of approvedIds) {
      try {
        updateAssignmentStatus(id, "confirmed", "manager");
        approvedCount++;
      } catch (e) {
        Logger.log(`承認エラー [${id}]: ${(e as Error).message}`);
      }
    }

    // 却下処理
    for (const id of rejectedIds) {
      try {
        updateAssignmentStatus(id, "cancelled", "manager");
        rejectedCount++;
      } catch (e) {
        Logger.log(`却下エラー [${id}]: ${(e as Error).message}`);
      }
    }

    writeAuditLog({
      action: "BATCH_CONFIRMATION",
      actor: "manager",
      target: targetDate,
      detail: `承認: ${approvedCount}件, 却下: ${rejectedCount}件`,
    });

    return {
      success: true,
      approvedCount,
      rejectedCount,
      message: `承認 ${approvedCount}件、却下 ${rejectedCount}件を処理しました`,
    };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ══════════════════════════════════════════════════════════
// 共通ヘルパー
// ══════════════════════════════════════════════════════════

/**
 * チャットメッセージ用シートを取得/作成
 */
function getChatMessagesSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName("ChatMessages");
  if (!sheet) {
    sheet = ss.insertSheet("ChatMessages");
    sheet.appendRow(["messageId", "sessionId", "role", "content", "timestamp", "status"]);
  }
  return sheet;
}

/**
 * シフト区分から開始時刻を取得
 */
function getShiftStartHour(shift: string): number {
  const map: Record<string, number> = { morning: 6, afternoon: 14, night: 22 };
  return map[shift] ?? 8;
}

/**
 * シフト区分から終了時刻を取得
 */
function getShiftEndHour(shift: string): number {
  const map: Record<string, number> = { morning: 14, afternoon: 22, night: 6 };
  return map[shift] ?? 17;
}
