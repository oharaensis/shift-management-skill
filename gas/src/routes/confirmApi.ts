/**
 * 確認画面用 API
 * ドラフト・提案の承認/却下を処理
 */

/** 未処理の確認項目一覧を取得 */
function handleGetPendingConfirmations(params: Record<string, string>): Record<string, unknown> {
  const type = params.type; // "worker_draft" | "line_draft" | "assignment_proposal" | undefined (全件)

  let items = getPendingConfirmations();
  if (type) {
    items = items.filter((i) => i.type === type);
  }

  // 各アイテムの詳細を付加
  const enriched = items.map((item) => {
    let detail: Record<string, unknown> = {};

    switch (item.type) {
      case "worker_draft": {
        const draft = getWorkerDraftById(item.referenceId);
        if (draft) {
          detail = { draftData: JSON.parse(draft.data), sessionId: draft.sessionId };
        }
        break;
      }
      case "line_draft": {
        const draft = getLineDraftById(item.referenceId);
        if (draft) {
          detail = { draftData: JSON.parse(draft.data), sessionId: draft.sessionId };
        }
        break;
      }
      case "assignment_proposal": {
        const proposal = getProposalById(item.referenceId);
        if (proposal) {
          detail = {
            proposalType: proposal.type,
            triggerType: proposal.triggerType,
            proposalData: JSON.parse(proposal.proposalJson),
          };
        }
        break;
      }
    }

    return {
      id: item.id,
      type: item.type,
      referenceId: item.referenceId,
      summary: item.summary,
      createdAt: item.createdAt,
      detail,
    };
  });

  return { success: true, data: enriched };
}

/** ドラフト詳細取得 */
function handleGetDraftDetail(params: Record<string, string>): Record<string, unknown> {
  const draftId = params.draftId;
  const type = params.type; // "worker" | "line"

  if (!draftId) return { success: false, error: "draftId が必要です" };

  if (type === "worker") {
    const draft = getWorkerDraftById(draftId);
    if (!draft) return { success: false, error: "ドラフトが見つかりません" };
    return {
      success: true,
      data: {
        id: draft.id,
        status: draft.status,
        data: JSON.parse(draft.data),
        formatted: formatWorkerDraftForConfirmation(draft),
        createdAt: draft.createdAt,
      },
    };
  }

  if (type === "line") {
    const draft = getLineDraftById(draftId);
    if (!draft) return { success: false, error: "ドラフトが見つかりません" };
    return {
      success: true,
      data: {
        id: draft.id,
        status: draft.status,
        data: JSON.parse(draft.data),
        formatted: formatLineDraftForConfirmation(draft),
        createdAt: draft.createdAt,
      },
    };
  }

  return { success: false, error: "type は 'worker' または 'line' を指定してください" };
}

/** 承認/却下の実行 */
function handleConfirmAction(body: Record<string, unknown>): Record<string, unknown> {
  const type = String(body.type ?? "");
  const referenceId = String(body.referenceId ?? "");
  const action = String(body.action ?? ""); // "approve" | "reject"
  const approvedBy = String(body.approvedBy ?? "manager");
  const comment = String(body.comment ?? "");

  if (!type || !referenceId || !action) {
    return { success: false, error: "type, referenceId, action は必須です" };
  }

  try {
    switch (type) {
      case "worker_draft": {
        if (action === "approve") {
          const result = executeConfirmWorkerRegistration(referenceId, approvedBy, comment);
          // 確認キューのステータスも更新
          updateConfirmationQueueStatus(referenceId, "approved", approvedBy);
          return { success: true, workerId: result.workerId, workerName: result.workerName };
        } else {
          executeRejectWorkerDraft(referenceId, approvedBy, comment);
          updateConfirmationQueueStatus(referenceId, "rejected", approvedBy);
          return { success: true, message: "ドラフトを却下しました" };
        }
      }

      case "line_draft": {
        if (action === "approve") {
          const result = executeConfirmLineRegistration(referenceId, approvedBy, comment);
          updateConfirmationQueueStatus(referenceId, "approved", approvedBy);
          return { success: true, lineId: result.lineId, lineName: result.lineName };
        } else {
          executeRejectLineDraft(referenceId, approvedBy, comment);
          updateConfirmationQueueStatus(referenceId, "rejected", approvedBy);
          return { success: true, message: "ドラフトを却下しました" };
        }
      }

      case "assignment_proposal": {
        const selectedOption = Number(body.selectedOption ?? 0);
        if (action === "approve") {
          const result = executeApproveProposal(referenceId, approvedBy, selectedOption, comment);
          updateConfirmationQueueStatus(referenceId, "approved", approvedBy);
          return { success: true, assignmentIds: result.assignmentIds };
        } else {
          executeRejectProposal(referenceId, approvedBy, comment);
          updateConfirmationQueueStatus(referenceId, "rejected", approvedBy);
          return { success: true, message: "提案を却下しました" };
        }
      }

      default:
        return { success: false, error: `不明なタイプ: ${type}` };
    }
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** 確認キューのステータスを更新するヘルパー */
function updateConfirmationQueueStatus(referenceId: string, status: string, resolvedBy: string): void {
  const items = getPendingConfirmations().filter((i) => i.referenceId === referenceId);
  for (const item of items) {
    item.status = status;
    item.resolvedAt = nowTimestamp();
    item.resolvedBy = resolvedBy;
    updateConfirmationQueueItem(item);
  }
}
