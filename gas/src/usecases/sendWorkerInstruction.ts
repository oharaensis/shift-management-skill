/**
 * ユースケース: ワーカーへの指示送信
 * Gmail経由でワーカーに業務指示・連絡を送信する
 */

interface WorkerInstructionInput {
  workerId: string;
  subject: string;
  body: string;
  instructionType: string; // "shift_change" | "general" | "urgent"
}

/** 個別ワーカーへ指示メール送信 */
function executeSendWorkerInstruction(input: WorkerInstructionInput): void {
  const worker = getWorkerById(input.workerId);
  if (!worker) throw new Error(`ワーカーが見つかりません: ${input.workerId}`);
  if (!worker.email) throw new Error(`ワーカーのメールアドレスが未設定です: ${input.workerId}`);

  const emailBody = formatWorkerInstructionEmail(worker, input.subject, input.body);

  const urgencyPrefix = input.instructionType === "urgent" ? "【緊急】" : "";

  sendEmail({
    to: worker.email,
    subject: `${urgencyPrefix}${input.subject}`,
    body: emailBody.text,
    htmlBody: emailBody.html,
  });

  writeAuditLog({
    action: "SEND_WORKER_INSTRUCTION",
    actor: "agent",
    target: input.workerId,
    detail: `指示メール送信: ${input.subject} (${input.instructionType})`,
  });
}

/** 複数ワーカーへ一斉指示送信 */
function executeSendBulkInstruction(
  workerIds: string[],
  subject: string,
  body: string,
  instructionType: string = "general"
): { sent: number; failed: number; errors: string[] } {
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const workerId of workerIds) {
    try {
      executeSendWorkerInstruction({
        workerId,
        subject,
        body,
        instructionType,
      });
      sent++;
    } catch (e) {
      failed++;
      errors.push(`${workerId}: ${(e as Error).message}`);
    }
  }

  writeAuditLog({
    action: "SEND_BULK_INSTRUCTION",
    actor: "agent",
    target: `${workerIds.length}名`,
    detail: `一斉指示送信: 成功=${sent}, 失敗=${failed}`,
  });

  return { sent, failed, errors };
}

/** ライン配置済みワーカー全員に通知 */
function executeSendLineNotification(
  lineId: string,
  date: string,
  subject: string,
  body: string
): void {
  const assignments = getAssignmentsByDate(date)
    .filter((a) => a.lineId === lineId && a.status === "confirmed");

  const workerIds = assignments.map((a) => a.workerId);
  executeSendBulkInstruction(workerIds, subject, body);
}
