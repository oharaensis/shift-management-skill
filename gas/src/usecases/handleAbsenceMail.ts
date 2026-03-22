/**
 * ユースケース: 欠勤記録（受動的API版）
 *
 * アーキテクチャ変更後:
 * - AI分析・提案生成・通知判断はすべてVPS上のOpenClawが担当
 * - GAS側はVPSエージェントからの logAbsence API呼び出しで
 *   欠勤レコードをスプレッドシートに保存し、カレンダーイベントを作成するのみ
 *
 * 旧フロー (廃止):
 *   メール受信 → GASがOpenClawにAI分析依頼 → 提案生成 → Discord通知 → 確認キュー
 *
 * 新フロー:
 *   VPS OpenClaw が getNewEmails でメール取得
 *   → VPS側でAI分析・提案生成
 *   → VPSが logAbsence API でGASに欠勤記録を依頼
 *   → VPSが sendDiscordMessage API で通知
 *   → VPSが logProposal API で提案記録
 */

/**
 * 欠勤レコードをスプレッドシートに保存し、カレンダーイベントを作成する
 *
 * VPSエージェントがAI分析済みのデータを送信してくる。
 * GAS側はデータの永続化のみを担当。
 *
 * @param params VPSエージェントから受け取る欠勤データ
 * @returns 作成された欠勤ログIDと結果
 */
function executeHandleAbsenceFromAgent(params: {
  workerId: string;
  workerName: string;
  date: string;
  reason: string;
  type: string;          // "absence" | "tardiness" | "early_leave"
  source: string;        // "email" | "chat" | "phone"
  emailMessageId?: string;
  proposalId?: string;
}): {
  absenceLogId: string;
  success: boolean;
  message: string;
} {
  const now = nowTimestamp();
  const absenceLogId = generateLogId();

  writeAuditLog({
    action: "ABSENCE_RECORD_START",
    actor: "vps_agent",
    target: params.workerId,
    detail: `欠勤記録開始: ${params.workerName}, 日付=${params.date}, 種別=${params.type}`,
  });

  try {
    // ── スプレッドシートに欠勤ログを記録 ──
    const absenceLog: AbsenceLog = {
      id: absenceLogId,
      workerId: params.workerId,
      workerName: params.workerName,
      date: params.date,
      reason: params.reason,
      type: params.type,
      notifiedAt: now,
      source: params.source,
      emailMessageId: params.emailMessageId ?? "",
      handledBy: "vps_agent",
      proposalId: params.proposalId ?? "",
      status: "confirmed",
      createdAt: now,
    };
    createAbsenceLog(absenceLog);

    // ── カレンダーに欠勤イベントを登録 ──
    try {
      createAbsenceEvent(absenceLog);
    } catch (calError) {
      Logger.log(`カレンダー登録エラー（処理は継続）: ${(calError as Error).message}`);
    }

    writeAuditLog({
      action: "ABSENCE_RECORD_COMPLETE",
      actor: "vps_agent",
      target: absenceLogId,
      detail: `欠勤記録完了: ${params.workerName}`,
    });

    return {
      absenceLogId,
      success: true,
      message: `${params.workerName}の${params.type}を記録しました`,
    };

  } catch (error) {
    const errorMsg = (error as Error).message;

    writeAuditLog({
      action: "ABSENCE_RECORD_ERROR",
      actor: "vps_agent",
      target: params.workerId,
      detail: `欠勤記録エラー: ${errorMsg}`,
    });

    return {
      absenceLogId: "",
      success: false,
      message: errorMsg,
    };
  }
}

/**
 * 旧エントリポイント（後方互換性のためスタブとして残す）
 * 既存コードから呼び出されてもエラーにならないようにする。
 *
 * @deprecated VPSエージェント経由の executeHandleAbsenceFromAgent を使用してください
 */
function executeHandleAbsenceMail(
  _message: GoogleAppsScript.Gmail.GmailMessage
): {
  absenceLogId: string;
  proposalId: string | null;
  success: boolean;
  message: string;
} {
  Logger.log("executeHandleAbsenceMail は廃止されました。VPSエージェントが logAbsence API を呼び出します。");

  return {
    absenceLogId: "",
    proposalId: null,
    success: false,
    message: "この関数は廃止されました。VPSエージェント経由で処理してください。",
  };
}
