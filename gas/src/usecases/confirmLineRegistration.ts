/**
 * ユースケース: ライン登録確定
 * ドラフトを承認してマスタデータに正式登録する
 */

function executeConfirmLineRegistration(
  draftId: string,
  approvedBy: string,
  comment: string = ""
): { lineId: string; lineName: string } {
  return withScriptLock(() => {
    const draft = getLineDraftById(draftId);
    if (!draft) throw new Error(`ラインドラフトが見つかりません: ${draftId}`);
    if (draft.status !== "pending") {
      throw new Error(`ドラフトは既に処理済みです: ${draft.status}`);
    }

    const data = JSON.parse(draft.data);
    const now = nowTimestamp();
    const lineId = generateLineId();

    const reqWorkers = Number(data.requiredWorkers) || 1;
    const line: Line = {
      id: lineId,
      name: data.name ?? "",
      area: data.area ?? "",
      requiredWorkers: reqWorkers,
      minWorkers: Number(data.minWorkers) || reqWorkers,
      maxWorkers: Number(data.maxWorkers) || reqWorkers,
      capacityTable: data.capacityTable ?? "",
      requiredSkills: Array.isArray(data.requiredSkills)
        ? data.requiredSkills.join(",")
        : (data.requiredSkills ?? ""),
      priority: Number(data.priority) || 3,
      operatingHours: data.operatingHours ?? "08:00-17:00",
      status: "active",
      flexibleStaffing: data.flexibleStaffing ?? "true",
      notes: data.notes ?? "",
      metadata: data.metadata ?? "",
      createdAt: now,
      updatedAt: now,
    };
    createLine(line);

    draft.status = "confirmed";
    draft.updatedAt = now;
    updateLineDraft(draft);

    createApprovalLog({
      id: generateLogId(),
      proposalId: draftId,
      action: "approve",
      approvedBy,
      comment,
      createdAt: now,
    });

    writeAuditLog({
      action: "CONFIRM_LINE_REGISTRATION",
      actor: approvedBy,
      target: lineId,
      detail: `ライン正式登録: ${line.name} (ドラフト: ${draftId})`,
    });

    return { lineId, lineName: line.name };
  });
}

/** ラインドラフトを却下 */
function executeRejectLineDraft(
  draftId: string,
  rejectedBy: string,
  reason: string = ""
): void {
  const draft = getLineDraftById(draftId);
  if (!draft) throw new Error(`ラインドラフトが見つかりません: ${draftId}`);
  if (draft.status !== "pending") {
    throw new Error(`ドラフトは既に処理済みです: ${draft.status}`);
  }

  const now = nowTimestamp();
  draft.status = "rejected";
  draft.updatedAt = now;
  updateLineDraft(draft);

  createApprovalLog({
    id: generateLogId(),
    proposalId: draftId,
    action: "reject",
    approvedBy: rejectedBy,
    comment: reason,
    createdAt: now,
  });

  writeAuditLog({
    action: "REJECT_LINE_DRAFT",
    actor: rejectedBy,
    target: draftId,
    detail: `ラインドラフト却下: ${reason}`,
  });
}
