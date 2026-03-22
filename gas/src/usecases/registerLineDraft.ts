/**
 * ユースケース: ラインドラフト登録
 * チャットインタビューの結果をドラフトとして保存し、確認キューに追加する
 */

function executeRegisterLineDraft(
  data: Record<string, unknown>,
  sessionId: string
): { draftId: string; summary: string } {
  // バリデーション
  const validation = validateLineData(data);
  if (!validation.valid) {
    throw new Error(`バリデーションエラー: ${validation.errors.join(", ")}`);
  }

  // ライン名重複チェック
  if (data.name && isLineNameDuplicate(String(data.name))) {
    throw new Error(`ライン名が既に登録されています: ${data.name}`);
  }

  const now = nowTimestamp();
  const draftId = generateDraftId();

  const draft: LineDraft = {
    id: draftId,
    data: JSON.stringify(data),
    status: "pending",
    sessionId,
    createdAt: now,
    updatedAt: now,
  };
  createLineDraft(draft);

  const summary = formatLineDraftForConfirmation(draft);
  createConfirmationQueueItem({
    id: generateUuid(),
    type: "line_draft",
    referenceId: draftId,
    summary,
    status: "pending",
    createdAt: now,
    resolvedAt: "",
    resolvedBy: "",
  });

  writeAuditLog({
    action: "REGISTER_LINE_DRAFT",
    actor: "agent",
    target: draftId,
    detail: `ラインドラフト作成: ${data.name} (セッション: ${sessionId})`,
  });

  return { draftId, summary };
}
