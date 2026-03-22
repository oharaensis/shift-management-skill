/**
 * Webhook / Agent API ルートハンドラー
 *
 * アーキテクチャ変更後:
 * - VPS上のOpenClawエージェントがGASにリクエストを送信する（GAS は受動的APIサーバー）
 * - handleAgentPoll: エージェントが未処理アイテム（メール・チャット）を取得
 * - handleAgentAction: エージェントがコマンドを実行（Discord送信・Gmail送信・データ更新など）
 * - Discord Webhook の受信処理はそのまま維持
 */

interface WebhookPayload {
  source: string;         // "agent" | "discord"
  event: string;          // イベント種別
  data: Record<string, unknown>;
  timestamp?: string;
  apiKey?: string;        // VPSエージェント認証用
}

// ══════════════════════════════════════════════════════════
// 認証ミドルウェア
// ══════════════════════════════════════════════════════════

/** エージェントAPIリクエストの認証チェック */
function authenticateAgentRequest(payload: WebhookPayload): void {
  const apiKey = String(payload.apiKey ?? "");
  if (!validateAgentApiKey(apiKey)) {
    throw new Error("認証エラー: 無効なAPIキーです");
  }
}

// ══════════════════════════════════════════════════════════
// メインルーター
// ══════════════════════════════════════════════════════════

/** Webhook リクエストのルーティング */
function handleWebhook(payload: WebhookPayload): Record<string, unknown> {
  writeAuditLog({
    action: "WEBHOOK_RECEIVED",
    actor: payload.source,
    target: payload.event,
    detail: JSON.stringify(payload.data).substring(0, 300),
  });

  switch (payload.source) {
    case "agent":
      authenticateAgentRequest(payload);
      return handleAgentWebhook(payload);
    case "discord":
      return handleDiscordWebhook(payload);
    default:
      return { success: false, error: `不明なWebhookソース: ${payload.source}` };
  }
}

// ══════════════════════════════════════════════════════════
// Agent API (VPS OpenClaw → GAS)
// ══════════════════════════════════════════════════════════

/** エージェントからのWebhookをイベント種別で振り分け */
function handleAgentWebhook(payload: WebhookPayload): Record<string, unknown> {
  switch (payload.event) {
    case "poll":
      return handleAgentPoll(payload.data);
    case "action":
      return handleAgentAction(payload.data);
    default:
      return { success: false, error: `不明なエージェントイベント: ${payload.event}` };
  }
}

/**
 * handleAgentPoll — エージェントが未処理アイテムをポーリング
 *
 * VPSのOpenClawが定期的に呼び出し、処理すべき新規データを取得する。
 * 返却データ:
 * - newEmails: 未処理の欠勤/遅刻メール一覧
 * - chatMessages: フロントエンドからの未処理チャットメッセージ
 * - pendingConfirmations: 承認待ちの提案一覧
 */
function handleAgentPoll(data: Record<string, unknown>): Record<string, unknown> {
  logAgentRequest("poll", data);

  const pollType = String(data.type ?? "all");
  const result: Record<string, unknown> = { success: true };

  if (pollType === "all" || pollType === "emails") {
    result.newEmails = getNewEmailsForAgent();
  }

  if (pollType === "all" || pollType === "chat") {
    result.chatMessages = getChatMessagesForAgent();
  }

  if (pollType === "all" || pollType === "confirmations") {
    result.pendingConfirmations = getPendingConfirmationsForAgent();
  }

  return result;
}

/**
 * handleAgentAction — エージェントがコマンドを実行
 *
 * VPSのOpenClawがAI分析の結果に基づいてGASにアクションを指示する。
 */
function handleAgentAction(data: Record<string, unknown>): Record<string, unknown> {
  const actionType = String(data.actionType ?? "");
  logAgentRequest(actionType, data);

  switch (actionType) {
    case "markEmailProcessed":
      return agentMarkEmailProcessed(data);

    case "sendDiscordMessage":
      return agentSendDiscordMessage(data);

    case "sendGmail":
      return agentSendGmail(data);

    case "createCalendarEvent":
      return agentCreateCalendarEvent(data);

    case "updateAssignment":
      return agentUpdateAssignment(data);

    case "logAbsence":
      return agentLogAbsence(data);

    case "logProposal":
      return agentLogProposal(data);

    case "sendInquiryEmail":
      return agentSendInquiryEmail(data);

    case "updateWorkerNotes":
      return agentUpdateWorkerNotes(data);

    case "updateWorkerAvailability":
      return agentUpdateWorkerAvailability(data);

    case "requestDaysOff":
      return agentRequestDaysOff(data);

    case "updateLineInfo":
      return agentUpdateLineInfo(data);

    default:
      return { success: false, error: `不明なアクションタイプ: ${actionType}` };
  }
}

// ══════════════════════════════════════════════════════════
// ポーリング用データ取得ヘルパー
// ══════════════════════════════════════════════════════════

/** 未処理メールを取得してエージェントに返す */
function getNewEmailsForAgent(): Record<string, unknown>[] {
  try {
    const messages = searchAbsenceEmails(30); // 直近30分
    return messages.map((msg) => ({
      messageId: msg.getId(),
      from: msg.getFrom(),
      subject: msg.getSubject(),
      body: msg.getPlainBody(),
      date: msg.getDate().toISOString(),
    }));
  } catch (e) {
    Logger.log(`メール取得エラー: ${(e as Error).message}`);
    return [];
  }
}

/** 全未処理メールを取得してエージェントに返す（AI分類用） */
function getAllUnprocessedEmailsForAgent(): Record<string, unknown>[] {
  try {
    const messages = searchAllUnprocessedEmails(60);
    return messages.map((msg) => ({
      messageId: msg.getId(),
      from: msg.getFrom(),
      to: msg.getTo(),
      subject: msg.getSubject(),
      body: msg.getPlainBody(),
      date: msg.getDate().toISOString(),
      isRead: !msg.isUnread(),
      labels: msg.getThread().getLabels().map((l: GoogleAppsScript.Gmail.GmailLabel) => l.getName()),
    }));
  } catch (e) {
    Logger.log(`全メール取得エラー: ${(e as Error).message}`);
    return [];
  }
}

/** 出勤打診への返信メールを取得してエージェントに返す */
function getResponseEmailsForAgent(): Record<string, unknown>[] {
  try {
    const messages = searchResponseEmails(30);
    return messages.map((msg) => ({
      messageId: msg.getId(),
      from: msg.getFrom(),
      subject: msg.getSubject(),
      body: msg.getPlainBody(),
      date: msg.getDate().toISOString(),
    }));
  } catch (e) {
    Logger.log(`返信メール取得エラー: ${(e as Error).message}`);
    return [];
  }
}

/** ワーカーからの勤務希望メールを取得してエージェントに返す */
function getWorkerRequestEmailsForAgent(): Record<string, unknown>[] {
  try {
    const messages = searchWorkerRequestEmails(60);
    return messages.map((msg) => ({
      messageId: msg.getId(),
      from: msg.getFrom(),
      to: msg.getTo(),
      subject: msg.getSubject(),
      body: msg.getPlainBody(),
      date: msg.getDate().toISOString(),
      isRead: !msg.isUnread(),
      labels: msg.getThread().getLabels().map((l: GoogleAppsScript.Gmail.GmailLabel) => l.getName()),
    }));
  } catch (e) {
    Logger.log(`勤務希望メール取得エラー: ${(e as Error).message}`);
    return [];
  }
}

/** 未処理チャットメッセージを取得（確認キューから "chat" タイプを抽出） */
function getChatMessagesForAgent(): Record<string, unknown>[] {
  try {
    const pending = getPendingConfirmations().filter((item) => item.type === "chat");
    return pending.map((item) => ({
      id: item.id,
      type: item.type,
      summary: item.summary,
      referenceId: item.referenceId,
      createdAt: item.createdAt,
    }));
  } catch (e) {
    Logger.log(`チャットメッセージ取得エラー: ${(e as Error).message}`);
    return [];
  }
}

/** 承認待ち提案を取得 */
function getPendingConfirmationsForAgent(): Record<string, unknown>[] {
  try {
    const proposals = getPendingProposals();
    return proposals.map((p) => ({
      id: p.id,
      type: p.type,
      status: p.status,
      proposalJson: p.proposalJson,
      createdAt: p.createdAt,
    }));
  } catch (e) {
    Logger.log(`承認待ち取得エラー: ${(e as Error).message}`);
    return [];
  }
}

// ══════════════════════════════════════════════════════════
// アクション実行ヘルパー
// ══════════════════════════════════════════════════════════

/** メールを処理済みにマーク（スター + 既読 + ラベル除去） */
function agentMarkEmailProcessed(data: Record<string, unknown>): Record<string, unknown> {
  const messageId = String(data.messageId ?? "");
  if (!messageId) return { success: false, error: "messageId が必要です" };

  try {
    const message = GmailApp.getMessageById(messageId);
    if (message) {
      // スターを付ける（検索フィルタの -is:starred で除外される）
      message.star();
      // 既読にする（is:unread のキーワード検索からも除外される）
      message.markRead();
      // 関連するラベルを除去（ラベル検索からも除外される）
      const thread = message.getThread();
      const labelNames = [getAbsenceMailLabel(), getResponseMailLabel(), getWorkerRequestMailLabel()];
      for (const labelName of labelNames) {
        const label = GmailApp.getUserLabelByName(labelName);
        if (label) {
          thread.removeLabel(label);
        }
      }
    }
    return { success: true, message: `メール ${messageId} を処理済みにしました` };
  } catch (e) {
    return { success: false, error: `メール処理済みマーク失敗: ${(e as Error).message}` };
  }
}

/** Discord メッセージ送信 */
function agentSendDiscordMessage(data: Record<string, unknown>): Record<string, unknown> {
  const content = String(data.content ?? "");
  const urgent = Boolean(data.urgent);
  const rawEmbeds = data.embeds as Record<string, unknown>[] | undefined;

  const payload: DiscordWebhookPayload = {};
  if (content) payload.content = content;

  // embeds のサニタイズ: Discord APIの型要件に合わせる
  if (rawEmbeds && Array.isArray(rawEmbeds) && rawEmbeds.length > 0) {
    payload.embeds = rawEmbeds.map((embed) => {
      const sanitized: DiscordEmbed = {};
      if (embed.title) sanitized.title = String(embed.title).substring(0, 256);
      if (embed.description) sanitized.description = String(embed.description).substring(0, 4096);
      if (embed.color !== undefined) sanitized.color = Number(embed.color) || 0;
      if (embed.footer && typeof embed.footer === "object") {
        sanitized.footer = { text: String((embed.footer as Record<string, unknown>).text ?? "").substring(0, 2048) };
      }
      if (embed.timestamp) sanitized.timestamp = String(embed.timestamp);
      if (Array.isArray(embed.fields)) {
        sanitized.fields = (embed.fields as Record<string, unknown>[]).map((f) => ({
          name: String(f.name ?? "").substring(0, 256) || "\u200b",
          value: String(f.value ?? "").substring(0, 1024) || "\u200b",
          inline: Boolean(f.inline ?? false),
        }));
      }
      return sanitized;
    });
  }

  if (!payload.content && (!payload.embeds || payload.embeds.length === 0)) {
    return { success: false, error: "content または embeds が必要です" };
  }

  try {
    sendDiscordMessage(payload, urgent);
    return { success: true, message: "Discord メッセージを送信しました" };
  } catch (e) {
    return { success: false, error: `Discord送信失敗: ${(e as Error).message}` };
  }
}

/** Gmail 送信 */
function agentSendGmail(data: Record<string, unknown>): Record<string, unknown> {
  const to = String(data.to ?? "");
  const subject = String(data.subject ?? "");
  const body = String(data.body ?? "");
  const htmlBody = data.htmlBody ? String(data.htmlBody) : undefined;

  if (!to || !subject) {
    return { success: false, error: "to と subject が必要です" };
  }

  sendEmail({ to, subject, body, htmlBody });
  return { success: true, message: `メールを ${to} に送信しました` };
}

/** カレンダーイベント作成 */
function agentCreateCalendarEvent(data: Record<string, unknown>): Record<string, unknown> {
  const title = String(data.title ?? "");
  const date = String(data.date ?? "");
  const description = String(data.description ?? "");
  const eventType = String(data.eventType ?? "absence"); // "absence" | "assignment"

  if (!title || !date) {
    return { success: false, error: "title と date が必要です" };
  }

  try {
    if (eventType === "absence") {
      const absenceLog: AbsenceLog = {
        id: String(data.absenceLogId ?? generateLogId()),
        workerId: String(data.workerId ?? ""),
        workerName: String(data.workerName ?? ""),
        date,
        reason: String(data.reason ?? ""),
        type: String(data.type ?? "absence"),
        notifiedAt: nowTimestamp(),
        source: "agent",
        emailMessageId: "",
        handledBy: "vps_agent",
        proposalId: "",
        status: "confirmed",
        createdAt: nowTimestamp(),
      };
      createAbsenceEvent(absenceLog);
    } else {
      const assignment: DailyAssignment = {
        id: String(data.assignmentId ?? generateAssignmentId()),
        date,
        lineId: String(data.lineId ?? ""),
        lineName: String(data.lineName ?? ""),
        workerId: String(data.workerId ?? ""),
        workerName: String(data.workerName ?? ""),
        shift: String(data.shift ?? "morning"),
        status: "confirmed",
        proposalId: "",
        calendarEventId: "",
        createdAt: nowTimestamp(),
        updatedAt: nowTimestamp(),
      };
      const eventId = createAssignmentEvent(assignment);
      assignment.calendarEventId = eventId;
      createAssignment(assignment);
      return { success: true, assignmentId: assignment.id, calendarEventId: eventId };
    }

    return { success: true, message: `カレンダーイベントを作成しました: ${title}` };
  } catch (e) {
    return { success: false, error: `カレンダーイベント作成失敗: ${(e as Error).message}` };
  }
}

/** 配置データ更新 */
function agentUpdateAssignment(data: Record<string, unknown>): Record<string, unknown> {
  const assignmentId = String(data.assignmentId ?? "");
  if (!assignmentId) return { success: false, error: "assignmentId が必要です" };

  try {
    const existing = getAssignmentById(assignmentId);
    if (!existing) return { success: false, error: `配置が見つかりません: ${assignmentId}` };

    // 更新可能なフィールドを上書き
    if (data.status) existing.status = String(data.status);
    if (data.workerId) existing.workerId = String(data.workerId);
    if (data.workerName) existing.workerName = String(data.workerName);
    if (data.lineId) existing.lineId = String(data.lineId);
    if (data.lineName) existing.lineName = String(data.lineName);
    if (data.shift) existing.shift = String(data.shift);
    existing.updatedAt = nowTimestamp();

    updateAssignment(existing);

    // キャンセル時はカレンダーイベントも削除
    if (existing.status === "cancelled" && existing.calendarEventId) {
      try {
        deleteCalendarEvent(existing.calendarEventId);
      } catch (calErr) {
        Logger.log(`カレンダー削除エラー: ${(calErr as Error).message}`);
      }
    }

    return { success: true, message: `配置 ${assignmentId} を更新しました` };
  } catch (e) {
    return { success: false, error: `配置更新失敗: ${(e as Error).message}` };
  }
}

/** 欠勤ログ記録（VPSエージェントがAI分析後に呼び出す） */
function agentLogAbsence(data: Record<string, unknown>): Record<string, unknown> {
  try {
    const now = nowTimestamp();
    const absenceLogId = String(data.absenceLogId ?? generateLogId());

    const absenceLog: AbsenceLog = {
      id: absenceLogId,
      workerId: String(data.workerId ?? ""),
      workerName: String(data.workerName ?? ""),
      date: String(data.date ?? toDateString()),
      reason: String(data.reason ?? ""),
      type: String(data.type ?? "absence"),
      notifiedAt: now,
      source: String(data.source ?? "agent"),
      emailMessageId: String(data.emailMessageId ?? ""),
      handledBy: "vps_agent",
      proposalId: String(data.proposalId ?? ""),
      status: String(data.status ?? "confirmed"),
      createdAt: now,
    };

    createAbsenceLog(absenceLog);

    // カレンダーに欠勤イベントを登録
    try {
      createAbsenceEvent(absenceLog);
    } catch (calError) {
      Logger.log(`カレンダー登録エラー（処理は継続）: ${(calError as Error).message}`);
    }

    return { success: true, absenceLogId, message: `欠勤ログを記録しました: ${absenceLog.workerName}` };
  } catch (e) {
    return { success: false, error: `欠勤ログ記録失敗: ${(e as Error).message}` };
  }
}

/** 提案ログ記録（VPSエージェントがAI提案生成後に呼び出す） */
function agentLogProposal(data: Record<string, unknown>): Record<string, unknown> {
  try {
    const now = nowTimestamp();
    const proposalId = String(data.proposalId ?? generateProposalId());

    const proposalLog: ProposalLog = {
      id: proposalId,
      type: String(data.type ?? "absence_cover"),
      triggerType: String(data.triggerType ?? "agent"),
      triggerId: String(data.triggerId ?? ""),
      proposalJson: String(data.proposalJson ?? "{}"),
      status: "pending",
      discordMessageId: "",
      approvedBy: "",
      approvedAt: "",
      createdAt: now,
    };

    createProposalLog(proposalLog);

    // 確認キューに追加
    createConfirmationQueueItem({
      id: generateUuid(),
      type: "assignment_proposal",
      referenceId: proposalId,
      summary: String(data.summary ?? `配置提案 ${proposalId}`),
      status: "pending",
      createdAt: now,
      resolvedAt: "",
      resolvedBy: "",
    });

    return { success: true, proposalId, message: `提案ログを記録しました` };
  } catch (e) {
    return { success: false, error: `提案ログ記録失敗: ${(e as Error).message}` };
  }
}

/**
 * 出勤打診メール送信（AUTO_SEND_INQUIRY設定に従い送信or下書き）
 * エージェントが欠勤検知時に、管理者への案提示と同時に候補者へ先行打診する
 */
function agentSendInquiryEmail(data: Record<string, unknown>): Record<string, unknown> {
  const to = String(data.to ?? "");
  const workerName = String(data.workerName ?? "");
  const date = String(data.date ?? "");
  const lineName = String(data.lineName ?? "");
  // subject 未指定時はデフォルト件名を生成
  const subject = String(data.subject ?? "") || `【出勤打診】${date ? date + " " : ""}${lineName || "シフト変更のご相談"}`;
  const body = String(data.body ?? "");

  if (!to) {
    return { success: false, error: "to が必要です" };
  }

  try {
    const result = sendOrDraftInquiryEmail({ to, subject, body });

    if (result.mode === "sent") {
      return { success: true, mode: "sent", message: `打診メールを ${to} に送信しました` };
    } else {
      return { success: true, mode: "draft", draftId: result.draftId, message: `打診メールの下書きを作成しました（宛先: ${to}）` };
    }
  } catch (e) {
    return { success: false, error: `打診メール処理失敗: ${(e as Error).message}` };
  }
}

/**
 * ワーカーのエージェントメモを更新
 * エージェントが対応履歴から学習した傾向・注意事項を記録する
 * 例: 「冬場に欠勤が多い」「急な依頼に柔軟」「重要ラインは避けた方が無難」
 */
function agentUpdateWorkerNotes(data: Record<string, unknown>): Record<string, unknown> {
  const workerId = String(data.workerId ?? "");
  const note = String(data.note ?? "");
  const append = Boolean(data.append ?? true); // デフォルトは追記

  if (!workerId || !note) {
    return { success: false, error: "workerId と note が必要です" };
  }

  try {
    const worker = getWorkerById(workerId);
    if (!worker) return { success: false, error: `ワーカーが見つかりません: ${workerId}` };

    const timestamp = toDateString();
    const newNote = `[${timestamp}] ${note}`;

    if (append && worker.notes) {
      worker.notes = worker.notes + "\n" + newNote;
    } else {
      worker.notes = newNote;
    }

    updateWorker(worker);

    writeAuditLog({
      action: "UPDATE_WORKER_NOTES",
      actor: "agent",
      target: workerId,
      detail: note,
    });

    return { success: true, message: `${worker.name} のメモを更新しました`, notes: worker.notes };
  } catch (e) {
    return { success: false, error: `ワーカーメモ更新失敗: ${(e as Error).message}` };
  }
}

/**
 * ワーカーの勤務可能日を更新（パートさんからの変更要望対応）
 * 例: 「来月から水曜日は入れなくなりました」→ availableDays を更新
 * Discord に変更報告を送信する
 */
/**
 * ライン情報をエージェントが更新
 * 生産能力テーブル、最低/最大人数、柔軟配置の可否、メタデータ（納期・材料等）を更新
 */
function agentUpdateLineInfo(data: Record<string, unknown>): Record<string, unknown> {
  const lineId = String(data.lineId ?? "");
  if (!lineId) return { success: false, error: "lineId が必要です" };

  try {
    const line = getLineById(lineId);
    if (!line) return { success: false, error: `ラインが見つかりません: ${lineId}` };

    const changes: string[] = [];

    if (data.minWorkers !== undefined) {
      const old = line.minWorkers;
      line.minWorkers = Number(data.minWorkers);
      changes.push(`最低人数: ${old} → ${line.minWorkers}`);
    }
    if (data.maxWorkers !== undefined) {
      const old = line.maxWorkers;
      line.maxWorkers = Number(data.maxWorkers);
      changes.push(`最大人数: ${old} → ${line.maxWorkers}`);
    }
    if (data.requiredWorkers !== undefined) {
      const old = line.requiredWorkers;
      line.requiredWorkers = Number(data.requiredWorkers);
      changes.push(`最適人数: ${old} → ${line.requiredWorkers}`);
    }
    if (data.capacityTable !== undefined) {
      line.capacityTable = typeof data.capacityTable === "string"
        ? data.capacityTable
        : JSON.stringify(data.capacityTable);
      changes.push(`生産能力テーブル更新`);
    }
    if (data.flexibleStaffing !== undefined) {
      line.flexibleStaffing = String(data.flexibleStaffing);
      changes.push(`柔軟配置: ${line.flexibleStaffing}`);
    }
    if (data.priority !== undefined) {
      line.priority = Number(data.priority);
      changes.push(`優先度: ${line.priority}`);
    }
    if (data.notes !== undefined) {
      line.notes = String(data.notes);
    }
    if (data.metadata !== undefined) {
      line.metadata = typeof data.metadata === "string"
        ? data.metadata
        : JSON.stringify(data.metadata);
      changes.push(`メタデータ更新`);
    }

    line.updatedAt = nowTimestamp();
    updateLine(line);

    writeAuditLog({
      action: "UPDATE_LINE_INFO",
      actor: "agent",
      target: lineId,
      detail: changes.join(", "),
    });

    return {
      success: true,
      message: `${line.name} の情報を更新しました`,
      changes,
    };
  } catch (e) {
    return { success: false, error: `ライン情報更新失敗: ${(e as Error).message}` };
  }
}

/**
 * 希望休の登録
 * 特定日の休み希望を登録し、既に配置がある場合はキャンセルする
 * Discord に報告する
 *
 * パラメータ:
 *   workerId: ワーカーID
 *   dates: 希望休日の配列 ["2026-04-20", "2026-04-25", "2026-04-26"]
 *   reason: 理由（任意）
 */
function agentRequestDaysOff(data: Record<string, unknown>): Record<string, unknown> {
  const workerId = String(data.workerId ?? "");
  const dates = data.dates as string[] | undefined;
  const reason = String(data.reason ?? "");

  if (!workerId || !dates || dates.length === 0) {
    return { success: false, error: "workerId と dates（日付の配列）が必要です" };
  }

  try {
    const worker = getWorkerById(workerId);
    if (!worker) return { success: false, error: `ワーカーが見つかりません: ${workerId}` };

    const now = nowTimestamp();
    const registeredDates: string[] = [];
    const cancelledAssignments: string[] = [];

    for (const date of dates) {
      // 1. 希望休を absence_logs に記録
      const logId = generateLogId();
      const absenceLog: AbsenceLog = {
        id: logId,
        workerId,
        workerName: worker.name,
        date,
        reason: reason || "希望休",
        type: "planned_leave",
        notifiedAt: now,
        source: "worker_request",
        emailMessageId: "",
        handledBy: "agent",
        proposalId: "",
        status: "confirmed",
        createdAt: now,
      };
      createAbsenceLog(absenceLog);
      registeredDates.push(date);

      // 2. 既に配置がある場合はキャンセル
      const existingAssignments = getAssignmentsByDate(date)
        .filter((a) => a.workerId === workerId && a.status !== "cancelled");

      for (const assignment of existingAssignments) {
        assignment.status = "cancelled";
        assignment.updatedAt = now;
        updateAssignment(assignment);

        // カレンダーイベントも削除
        if (assignment.calendarEventId) {
          try {
            deleteCalendarEvent(assignment.calendarEventId);
          } catch (calErr) {
            Logger.log(`カレンダー削除エラー: ${(calErr as Error).message}`);
          }
        }

        cancelledAssignments.push(`${date} ${assignment.lineName} ${assignment.shift}`);
      }
    }

    // 3. Discord 報告
    const dateLabels = registeredDates.map((d) => {
      const dt = parseDate(d);
      return `${formatDateJapanese(dt)}`;
    }).join("、");

    let description = `**${worker.name}** (${worker.employmentType}) が希望休を申請しました。\n\n**希望休：** ${dateLabels}`;
    if (reason) description += `\n**理由：** ${reason}`;

    if (cancelledAssignments.length > 0) {
      description += `\n\n**自動キャンセルされた配置 (${cancelledAssignments.length}件)：**\n` +
        cancelledAssignments.map((c) => `・${c}`).join("\n") +
        "\n\n⚠️ 該当日の人員不足が発生する可能性があります。代替配置の検討をお願いします。";
    }

    sendDiscordMessage({
      embeds: [{
        title: `希望休申請：${worker.name}`,
        color: 15844367,
        description,
      }],
    });

    // 4. ワーカーメモにも記録
    const noteEntry = `[${toDateString()}] 希望休申請: ${dateLabels}${reason ? " (" + reason + ")" : ""}`;
    worker.notes = worker.notes ? worker.notes + "\n" + noteEntry : noteEntry;
    worker.updatedAt = now;
    updateWorker(worker);

    writeAuditLog({
      action: "REQUEST_DAYS_OFF",
      actor: "agent",
      target: workerId,
      detail: `希望休: ${registeredDates.join(", ")} / キャンセル: ${cancelledAssignments.length}件`,
    });

    return {
      success: true,
      message: `${worker.name} の希望休を${registeredDates.length}日分登録しました`,
      registeredDates,
      cancelledAssignments,
    };
  } catch (e) {
    return { success: false, error: `希望休登録失敗: ${(e as Error).message}` };
  }
}

function agentUpdateWorkerAvailability(data: Record<string, unknown>): Record<string, unknown> {
  const workerId = String(data.workerId ?? "");
  const newAvailableDays = String(data.availableDays ?? "");
  const reason = String(data.reason ?? "");
  const effectiveFrom = String(data.effectiveFrom ?? "");

  if (!workerId || !newAvailableDays) {
    return { success: false, error: "workerId と availableDays が必要です" };
  }

  try {
    const worker = getWorkerById(workerId);
    if (!worker) return { success: false, error: `ワーカーが見つかりません: ${workerId}` };

    const oldDays = worker.availableDays;
    worker.availableDays = newAvailableDays;
    worker.updatedAt = nowTimestamp();

    // notesにも変更履歴を追記
    const timestamp = toDateString();
    const changeNote = `[${timestamp}] 勤務可能日変更: ${oldDays} → ${newAvailableDays}${reason ? " (理由: " + reason + ")" : ""}${effectiveFrom ? " ※" + effectiveFrom + "から適用" : ""}`;
    worker.notes = worker.notes ? worker.notes + "\n" + changeNote : changeNote;

    updateWorker(worker);

    // Discord に報告
    const embed = {
      title: `勤務可能日変更：${worker.name} (${worker.employmentType})`,
      color: 15844367,
      description: `**変更前：** ${oldDays}\n**変更後：** ${newAvailableDays}${reason ? "\n**理由：** " + reason : ""}${effectiveFrom ? "\n**適用開始：** " + effectiveFrom : ""}\n\n今後のシフト提案にこの変更が自動的に反映されます。`,
    };
    sendDiscordMessage({ embeds: [embed] });

    writeAuditLog({
      action: "UPDATE_WORKER_AVAILABILITY",
      actor: "agent",
      target: workerId,
      detail: `${oldDays} → ${newAvailableDays}`,
    });

    return {
      success: true,
      message: `${worker.name} の勤務可能日を更新しました`,
      oldDays,
      newDays: newAvailableDays,
    };
  } catch (e) {
    return { success: false, error: `勤務可能日更新失敗: ${(e as Error).message}` };
  }
}

// ══════════════════════════════════════════════════════════
// Discord Webhook 受信（既存機能を維持）
// ══════════════════════════════════════════════════════════

/** Discord からの Webhook (Interaction) */
function handleDiscordWebhook(payload: WebhookPayload): Record<string, unknown> {
  switch (payload.event) {
    case "approval_response": {
      // 管理者がDiscordから承認/却下した場合
      const proposalId = String(payload.data.proposalId ?? "");
      const action = String(payload.data.action ?? "");
      const userId = String(payload.data.userId ?? "discord_user");
      const comment = String(payload.data.comment ?? "");

      if (action === "approve") {
        const result = executeApproveProposal(proposalId, userId, 0, comment);
        return { success: true, assignmentIds: result.assignmentIds };
      } else if (action === "reject") {
        executeRejectProposal(proposalId, userId, comment);
        return { success: true, message: "提案を却下しました" };
      }

      return { success: false, error: `不明なアクション: ${action}` };
    }

    case "command": {
      // Discordスラッシュコマンド
      const command = String(payload.data.command ?? "");
      return handleDiscordCommand(command, payload.data);
    }

    default:
      return { success: true, message: `Discord イベント ${payload.event} は未対応` };
  }
}

/** Discord コマンド処理 */
function handleDiscordCommand(
  command: string,
  data: Record<string, unknown>
): Record<string, unknown> {
  switch (command) {
    case "status": {
      const today = toDateString();
      const coverage = validateLineCoverage(today);
      return {
        success: true,
        data: {
          date: today,
          coverage: coverage.map((c) => ({
            line: c.lineName,
            status: c.isCovered ? "充足" : `不足${c.shortage}名`,
            assigned: c.assigned,
            required: c.required,
          })),
        },
      };
    }

    case "pending": {
      const proposals = getPendingProposals();
      return {
        success: true,
        data: proposals.map((p) => ({
          id: p.id,
          type: p.type,
          createdAt: p.createdAt,
        })),
      };
    }

    default:
      return { success: false, error: `不明なコマンド: ${command}` };
  }
}
