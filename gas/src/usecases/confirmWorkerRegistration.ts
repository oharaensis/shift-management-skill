/**
 * ユースケース: ワーカー登録確定
 * ドラフトを承認してマスタデータに正式登録する
 */

function executeConfirmWorkerRegistration(
  draftId: string,
  approvedBy: string,
  comment: string = ""
): { workerId: string; workerName: string } {
  return withScriptLock(() => {
    // ドラフト取得
    const draft = getWorkerDraftById(draftId);
    if (!draft) throw new Error(`ワーカードラフトが見つかりません: ${draftId}`);
    if (draft.status !== "pending") {
      throw new Error(`ドラフトは既に処理済みです: ${draft.status}`);
    }

    const data = JSON.parse(draft.data);
    const now = nowTimestamp();
    const workerId = generateWorkerId();

    // マスタに正式登録
    const worker: Worker = {
      id: workerId,
      name: data.name ?? "",
      email: data.email ?? "",
      phone: data.phone ?? "",
      employmentType: data.employmentType ?? "正社員",
      availableDays: Array.isArray(data.availableDays)
        ? data.availableDays.join(",")
        : (data.availableDays ?? ""),
      maxHoursPerWeek: Number(data.maxHoursPerWeek) || 40,
      status: "active",
      reminderEnabled: data.reminderEnabled ?? "true",
      notes: data.notes ?? "",
      createdAt: now,
      updatedAt: now,
    };
    createWorker(worker);

    // スキルがある場合は登録
    if (Array.isArray(data.skills)) {
      for (const skill of data.skills) {
        const skillData: WorkerSkill = {
          workerId,
          skillName: typeof skill === "string" ? skill : (skill.skillName ?? skill.name ?? ""),
          level: typeof skill === "string" ? 1 : (skill.level ?? 1),
          certified: typeof skill === "string" ? false : Boolean(skill.certified ?? false),
          certifiedDate: "",
        };
        addWorkerSkill(skillData);
      }
    }

    // ドラフトのステータス更新
    draft.status = "confirmed";
    draft.updatedAt = now;
    updateWorkerDraft(draft);

    // 承認ログ記録
    createApprovalLog({
      id: generateLogId(),
      proposalId: draftId,
      action: "approve",
      approvedBy,
      comment,
      createdAt: now,
    });

    // 監査ログ
    writeAuditLog({
      action: "CONFIRM_WORKER_REGISTRATION",
      actor: approvedBy,
      target: workerId,
      detail: `ワーカー正式登録: ${worker.name} (ドラフト: ${draftId})`,
    });

    return { workerId, workerName: worker.name };
  });
}

/** ワーカードラフトを却下 */
function executeRejectWorkerDraft(
  draftId: string,
  rejectedBy: string,
  reason: string = ""
): void {
  const draft = getWorkerDraftById(draftId);
  if (!draft) throw new Error(`ワーカードラフトが見つかりません: ${draftId}`);
  if (draft.status !== "pending") {
    throw new Error(`ドラフトは既に処理済みです: ${draft.status}`);
  }

  const now = nowTimestamp();
  draft.status = "rejected";
  draft.updatedAt = now;
  updateWorkerDraft(draft);

  createApprovalLog({
    id: generateLogId(),
    proposalId: draftId,
    action: "reject",
    approvedBy: rejectedBy,
    comment: reason,
    createdAt: now,
  });

  writeAuditLog({
    action: "REJECT_WORKER_DRAFT",
    actor: rejectedBy,
    target: draftId,
    detail: `ワーカードラフト却下: ${reason}`,
  });
}
