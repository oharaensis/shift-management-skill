/**
 * ユースケース: 配置提案の作成
 *
 * アーキテクチャ変更後:
 * - AI提案生成はVPS上のOpenClawが担当
 * - GAS側は提案データの保存・通知・承認フローのみ担当
 * - VPSエージェントは logProposal API を使って提案を記録する
 */

interface AssignmentProposalInput {
  date: string;
  reason: string;  // "daily_plan" | "rebalance" | "absence_cover"
  targetLineId?: string;
  absentWorkerId?: string;
  additionalConstraints?: Record<string, unknown>;
}

/**
 * @deprecated VPSエージェントが logProposal API を使用してください。
 * GAS単体での提案生成はサポートされなくなりました。
 */
function executeCreateAssignmentProposal(
  _input: AssignmentProposalInput
): { proposalId: string; summary: string; optionCount: number } {
  throw new Error(
    "executeCreateAssignmentProposal は廃止されました。" +
    "提案生成はVPS側のOpenClawが行い、logProposal APIで記録してください。"
  );
}

/**
 * 提案を承認し、配置データを確定する
 */
function executeApproveProposal(
  proposalId: string,
  approvedBy: string,
  selectedOptionIndex: number = 0,
  comment: string = ""
): { assignmentIds: string[] } {
  return withScriptLock(() => {
    const proposal = getProposalById(proposalId);
    if (!proposal) throw new Error(`提案が見つかりません: ${proposalId}`);
    if (proposal.status !== "pending") {
      throw new Error(`提案は既に処理済みです: ${proposal.status}`);
    }

    const now = nowTimestamp();
    const proposalData = JSON.parse(proposal.proposalJson);
    const assignmentIds: string[] = [];

    // 選択されたオプションの配置データを取得
    const assignments = Array.isArray(proposalData.assignments)
      ? proposalData.assignments
      : [];

    // 各配置を正式登録
    for (const assignment of assignments) {
      const assignmentId = generateAssignmentId();
      const newAssignment: DailyAssignment = {
        id: assignmentId,
        date: String(assignment.date ?? proposalData.date ?? toDateString()),
        lineId: String(assignment.lineId),
        lineName: String(assignment.lineName ?? ""),
        workerId: String(assignment.workerId),
        workerName: String(assignment.workerName ?? ""),
        shift: String(assignment.shift ?? "morning"),
        status: "confirmed",
        proposalId,
        calendarEventId: "",
        createdAt: now,
        updatedAt: now,
      };
      createAssignment(newAssignment);
      assignmentIds.push(assignmentId);

      // カレンダーイベント作成
      try {
        const eventId = createAssignmentEvent(newAssignment);
        newAssignment.calendarEventId = eventId;
        updateAssignment(newAssignment);
      } catch (e) {
        Logger.log(`カレンダー登録エラー: ${(e as Error).message}`);
      }

      // ワーカーに通知メール
      try {
        sendShiftChangeNotification(
          newAssignment.workerId,
          newAssignment.date,
          newAssignment.lineName,
          newAssignment.shift,
          "new"
        );
      } catch (e) {
        Logger.log(`通知メール送信エラー: ${(e as Error).message}`);
      }
    }

    // 提案ステータスを更新
    proposal.status = "approved";
    proposal.approvedBy = approvedBy;
    proposal.approvedAt = now;
    updateProposalLog(proposal);

    // 承認ログ
    createApprovalLog({
      id: generateLogId(),
      proposalId,
      action: "approve",
      approvedBy,
      comment,
      createdAt: now,
    });

    // Discord通知
    sendApprovalNotification(proposalId, "approve", approvedBy, comment);

    writeAuditLog({
      action: "APPROVE_PROPOSAL",
      actor: approvedBy,
      target: proposalId,
      detail: `提案承認: ${assignmentIds.length}件の配置を確定`,
    });

    return { assignmentIds };
  });
}

/** 提案を却下 */
function executeRejectProposal(
  proposalId: string,
  rejectedBy: string,
  reason: string = ""
): void {
  const proposal = getProposalById(proposalId);
  if (!proposal) throw new Error(`提案が見つかりません: ${proposalId}`);
  if (proposal.status !== "pending") {
    throw new Error(`提案は既に処理済みです: ${proposal.status}`);
  }

  const now = nowTimestamp();
  proposal.status = "rejected";
  proposal.approvedBy = rejectedBy;
  proposal.approvedAt = now;
  updateProposalLog(proposal);

  createApprovalLog({
    id: generateLogId(),
    proposalId,
    action: "reject",
    approvedBy: rejectedBy,
    comment: reason,
    createdAt: now,
  });

  sendApprovalNotification(proposalId, "reject", rejectedBy, reason);

  writeAuditLog({
    action: "REJECT_PROPOSAL",
    actor: rejectedBy,
    target: proposalId,
    detail: `提案却下: ${reason}`,
  });
}
