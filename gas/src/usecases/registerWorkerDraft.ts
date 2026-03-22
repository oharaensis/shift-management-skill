/**
 * ユースケース: ワーカードラフト登録
 * チャットインタビューの結果をドラフトとして保存し、確認キューに追加する
 */

function executeRegisterWorkerDraft(
  data: Record<string, unknown>,
  sessionId: string
): { draftId: string; summary: string } {
  // バリデーション
  const validation = validateWorkerData(data);
  if (!validation.valid) {
    throw new Error(`バリデーションエラー: ${validation.errors.join(", ")}`);
  }

  // メール重複チェック
  if (data.email && isEmailDuplicate(String(data.email))) {
    throw new Error(`メールアドレスが既に登録されています: ${data.email}`);
  }

  const now = nowTimestamp();
  const draftId = generateDraftId();

  // ドラフトを保存
  const draft: WorkerDraft = {
    id: draftId,
    data: JSON.stringify(data),
    status: "pending",
    sessionId,
    createdAt: now,
    updatedAt: now,
  };
  createWorkerDraft(draft);

  // 確認キューに追加
  const summary = formatWorkerDraftForConfirmation(draft);
  createConfirmationQueueItem({
    id: generateUuid(),
    type: "worker_draft",
    referenceId: draftId,
    summary,
    status: "pending",
    createdAt: now,
    resolvedAt: "",
    resolvedBy: "",
  });

  // 監査ログ
  writeAuditLog({
    action: "REGISTER_WORKER_DRAFT",
    actor: "agent",
    target: draftId,
    detail: `ワーカードラフト作成: ${data.name} (セッション: ${sessionId})`,
  });

  return { draftId, summary };
}
