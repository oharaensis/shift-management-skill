/**
 * メインエントリポイント
 * GAS Web App の doGet / doPost を担当
 *
 * アーキテクチャ:
 *   GAS は受動的APIサーバー（Gateway to Google Workspace）。
 *   VPS上のOpenClawエージェントがイニシエーターとしてGAS APIをポーリング/呼び出しする。
 *
 * ルーティング構造:
 *   GET  ?action=gantt&from=...&to=...        → ガントデータ取得
 *   GET  ?action=daily&date=...               → 日別配置データ
 *   GET  ?action=worker_schedule&workerId=... → ワーカースケジュール
 *   GET  ?action=confirmations&type=...       → 確認項目一覧
 *   GET  ?action=draft_detail&draftId=...     → ドラフト詳細
 *   GET  ?action=workers&status=...           → ワーカー一覧
 *   GET  ?action=worker_detail&workerId=...   → ワーカー詳細
 *   GET  ?action=lines&status=...             → ライン一覧
 *   GET  ?action=line_detail&lineId=...       → ライン詳細
 *   GET  ?action=audit_logs&limit=...         → 監査ログ
 *
 *   ── Agent Polling API (VPS → GAS) ──
 *   GET  ?action=getNewEmails&apiKey=...          → 未処理メール取得
 *   GET  ?action=getChatMessages&apiKey=...       → 未処理チャットメッセージ取得
 *
 *   POST ?action=webhook                      → Webhook受信 (agent / discord)
 *   POST ?action=confirm                      → 承認/却下
 *   POST ?action=create_worker                → ワーカー作成
 *   POST ?action=update_worker                → ワーカー更新
 *   POST ?action=create_line                  → ライン作成
 *   POST ?action=update_line                  → ライン更新
 *   POST ?action=create_proposal              → 配置提案作成
 *   POST ?action=send_instruction             → ワーカー指示送信
 *   POST ?action=sync_calendar                → カレンダー同期
 *
 *   ── Agent Action API (VPS → GAS) ──
 *   POST ?action=getNewEmails                 → 未処理メール取得 (POST版)
 *   POST ?action=markEmailProcessed           → メール処理済みマーク
 *   POST ?action=getChatMessages              → 未処理チャットメッセージ取得
 *   POST ?action=sendDiscordMessage           → Discord メッセージ送信
 *   POST ?action=sendGmail                    → Gmail 送信
 *   POST ?action=createCalendarEvent          → カレンダーイベント作成
 *   POST ?action=updateAssignment             → 配置データ更新
 *   POST ?action=logAbsence                   → 欠勤ログ記録
 *   POST ?action=logProposal                  → 提案ログ記録
 *
 *   ── HTML UI (GAS HtmlService) ──
 *   GET  ?page=chat                           → チャットUI
 *   GET  ?page=viewer                         → ガントチャートビューワー
 *   GET  ?page=confirm                        → 配置確認ビュー
 *   GET  (パラメータなし)                      → チャットUI (デフォルト)
 */

/** GAS Web App GET ハンドラー */
function doGet(e: GoogleAppsScript.Events.DoGet): GoogleAppsScript.Content.TextOutput | GoogleAppsScript.HTML.HtmlOutput {
  const params = e.parameter;
  const page = params.page ?? "";
  const action = params.action ?? "";

  // ── HTML UI ルーティング ──
  // page パラメータがある場合、または action が空の場合は HTML を返す
  if (page || !action) {
    return serveHtmlPage(page || "chat");
  }

  let result: Record<string, unknown>;

  try {
    switch (action) {
      // ── ビューアー API ──
      case "gantt":
        result = handleGetGanttData(params);
        break;
      case "daily":
        result = handleGetDailyAssignments(params);
        break;
      case "worker_schedule":
        result = handleGetWorkerSchedule(params);
        break;

      // ── 確認 API ──
      case "confirmations":
        result = handleGetPendingConfirmations(params);
        break;
      case "draft_detail":
        result = handleGetDraftDetail(params);
        break;

      // ── 管理 API ──
      case "workers":
        result = handleGetWorkers(params);
        break;
      case "worker_detail":
        result = handleGetWorkerDetail(params);
        break;
      case "lines":
        result = handleGetLines(params);
        break;
      case "line_detail":
        result = handleGetLineDetail(params);
        break;
      case "audit_logs":
        result = handleGetAuditLogs(params);
        break;

      // ── Agent Polling API (認証必須) ──
      case "getNewEmails": {
        requireAgentAuth(params);
        result = { success: true, newEmails: getNewEmailsForAgent() };
        break;
      }
      case "getChatMessages": {
        requireAgentAuth(params);
        result = { success: true, chatMessages: getChatMessagesForAgent() };
        break;
      }

      // ── ヘルスチェック ──
      case "health":
        result = {
          success: true,
          status: "ok",
          timestamp: nowTimestamp(),
          version: "2.0.0",
          architecture: "passive-api",
        };
        break;

      default:
        result = {
          success: false,
          error: `不明なアクション: ${action}`,
          availableActions: [
            "gantt", "daily", "worker_schedule",
            "confirmations", "draft_detail",
            "workers", "worker_detail", "lines", "line_detail",
            "audit_logs", "health",
            "getNewEmails", "getChatMessages",
          ],
        };
    }
  } catch (error) {
    result = {
      success: false,
      error: (error as Error).message,
    };
  }

  return jsonResponse(result);
}

/**
 * POSTボディから data ラッパーを展開する
 * { action, apiKey, data: { foo: 1 } } → { action, apiKey, foo: 1 }
 * { action, apiKey, foo: 1 }           → { action, apiKey, foo: 1 } (そのまま)
 * これにより、エージェントが data ラッパーありでもなしでも動作する
 */
function flattenBodyData(body: Record<string, unknown>): Record<string, unknown> {
  const data = body.data as Record<string, unknown> | undefined;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    // data 内のフィールドをトップレベルにマージ（既存のトップレベルが優先）
    const merged = { ...data, ...body };
    delete merged.data;
    return merged;
  }
  return body;
}

/** GAS Web App POST ハンドラー */
function doPost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  let body: Record<string, unknown>;

  try {
    body = JSON.parse(e.postData?.contents ?? "{}");
  } catch (_) {
    return jsonResponse({ success: false, error: "Invalid JSON body" });
  }

  const action = String(body.action ?? e.parameter?.action ?? "");
  let result: Record<string, unknown>;

  try {
    switch (action) {
      // ── Webhook (agent / discord) ──
      case "webhook":
        result = handleWebhook(body as unknown as WebhookPayload);
        break;

      // ── 確認 API ──
      case "confirm":
        result = handleConfirmAction(body);
        break;

      // ── 管理 API ──
      case "create_worker":
        result = handleCreateWorker(body);
        break;
      case "update_worker":
        result = handleUpdateWorker(body);
        break;
      case "create_line":
        result = handleCreateLine(body);
        break;
      case "update_line":
        result = handleUpdateLine(body);
        break;

      // ── 提案・指示 ──
      case "create_proposal":
        result = handleCreateProposalFromAgent(body);
        break;
      case "send_instruction": {
        executeSendWorkerInstruction(body as unknown as WorkerInstructionInput);
        result = { success: true, message: "指示メールを送信しました" };
        break;
      }

      // ── カレンダー同期 ──
      case "sync_calendar": {
        const date = String(body.date ?? toDateString());
        const syncResult = executeSyncCalendarAssignments(date);
        result = { success: true, ...syncResult };
        break;
      }

      // ── Agent Action API (認証必須) ──
      // data ラッパー対応: { data: { ... } } でも { ... } でも動作する
      case "getNewEmails": {
        requireAgentAuthFromBody(body);
        result = { success: true, newEmails: getNewEmailsForAgent() };
        break;
      }
      case "getResponseEmails": {
        requireAgentAuthFromBody(body);
        result = { success: true, responseEmails: getResponseEmailsForAgent() };
        break;
      }
      case "getAllUnprocessedEmails": {
        requireAgentAuthFromBody(body);
        result = { success: true, emails: getAllUnprocessedEmailsForAgent() };
        break;
      }
      case "getWorkerRequestEmails": {
        requireAgentAuthFromBody(body);
        result = { success: true, workerRequests: getWorkerRequestEmailsForAgent() };
        break;
      }
      case "markEmailProcessed": {
        requireAgentAuthFromBody(body);
        result = agentMarkEmailProcessed(flattenBodyData(body));
        break;
      }
      case "getChatMessages": {
        requireAgentAuthFromBody(body);
        result = { success: true, chatMessages: getChatMessagesForAgent() };
        break;
      }
      case "sendDiscordMessage": {
        requireAgentAuthFromBody(body);
        result = agentSendDiscordMessage(flattenBodyData(body));
        break;
      }
      case "sendGmail": {
        requireAgentAuthFromBody(body);
        result = agentSendGmail(flattenBodyData(body));
        break;
      }
      case "createCalendarEvent": {
        requireAgentAuthFromBody(body);
        result = agentCreateCalendarEvent(flattenBodyData(body));
        break;
      }
      case "updateAssignment": {
        requireAgentAuthFromBody(body);
        result = agentUpdateAssignment(flattenBodyData(body));
        break;
      }
      case "logAbsence": {
        requireAgentAuthFromBody(body);
        result = agentLogAbsence(flattenBodyData(body));
        break;
      }
      case "logProposal": {
        requireAgentAuthFromBody(body);
        result = agentLogProposal(flattenBodyData(body));
        break;
      }
      case "sendInquiryEmail": {
        requireAgentAuthFromBody(body);
        result = agentSendInquiryEmail(flattenBodyData(body));
        break;
      }
      case "updateWorkerNotes": {
        requireAgentAuthFromBody(body);
        result = agentUpdateWorkerNotes(flattenBodyData(body));
        break;
      }
      case "updateWorkerAvailability": {
        requireAgentAuthFromBody(body);
        result = agentUpdateWorkerAvailability(flattenBodyData(body));
        break;
      }
      case "requestDaysOff": {
        requireAgentAuthFromBody(body);
        result = agentRequestDaysOff(flattenBodyData(body));
        break;
      }
      case "updateLineInfo": {
        requireAgentAuthFromBody(body);
        result = agentUpdateLineInfo(flattenBodyData(body));
        break;
      }
      case "getSettings": {
        requireAgentAuthFromBody(body);
        result = {
          success: true,
          settings: {
            AUTO_SEND_INQUIRY: getProperty("AUTO_SEND_INQUIRY", "false"),
            AUTO_SHIFT_PLANNER_ENABLED: getProperty("AUTO_SHIFT_PLANNER_ENABLED", "true"),
            REMINDER_MAIL_ENABLED: getProperty("REMINDER_MAIL_ENABLED", "true"),
            DEBUG_MODE: getProperty("DEBUG_MODE", "false"),
            MANAGER_EMAIL: getProperty("MANAGER_EMAIL"),
            DISCORD_WEBHOOK_URL: getProperty("DISCORD_WEBHOOK_URL") ? "設定済み" : "未設定",
            DISCORD_URGENT_WEBHOOK_URL: getProperty("DISCORD_URGENT_WEBHOOK_URL") ? "設定済み" : "未設定",
            ABSENCE_MAIL_LABEL: getAbsenceMailLabel(),
            RESPONSE_MAIL_LABEL: getResponseMailLabel(),
            WORKER_REQUEST_MAIL_LABEL: getWorkerRequestMailLabel(),
          },
        };
        break;
      }
      case "updateSettings": {
        requireAgentAuthFromBody(body);
        const flat = flattenBodyData(body);
        const allowedKeys = [
          "AUTO_SEND_INQUIRY", "AUTO_SHIFT_PLANNER_ENABLED",
          "REMINDER_MAIL_ENABLED", "DEBUG_MODE",
        ];
        const updated: string[] = [];
        for (const key of allowedKeys) {
          if (flat[key] !== undefined) {
            setProperty(key, String(flat[key]));
            updated.push(`${key}=${flat[key]}`);
          }
        }
        if (updated.length === 0) {
          result = { success: false, error: `変更可能な設定: ${allowedKeys.join(", ")}` };
        } else {
          result = { success: true, message: `設定を更新しました`, updated };
        }
        break;
      }
      case "debugCalendarEvents": {
        requireAgentAuthFromBody(body);
        const flat0 = flattenBodyData(body);
        const calDate = String(flat0.date ?? toDateString());
        const calEvents = getCalendarEventsForDate(parseDate(calDate));
        result = {
          success: true,
          date: calDate,
          eventCount: calEvents.length,
          events: calEvents.map((ev) => ({
            id: ev.getId(),
            title: ev.getTitle(),
            start: (ev.getStartTime() as unknown as Date).toISOString(),
            end: (ev.getEndTime() as unknown as Date).toISOString(),
          })),
        };
        break;
      }
      case "debugAssignments": {
        requireAgentAuthFromBody(body);
        const flat = flattenBodyData(body);
        const debugDate = String(flat.date ?? toDateString());
        const rawAssignments = getAssignmentsByDate(debugDate);
        result = {
          success: true,
          assignments: rawAssignments.map((a) => ({
            id: a.id, workerName: a.workerName, lineName: a.lineName,
            status: a.status, calendarEventId: a.calendarEventId || "(empty)",
            shift: a.shift, date: a.date,
          })),
        };
        break;
      }
      case "syncCalendarChanges": {
        requireAgentAuthFromBody(body);
        const deleted = syncDeletedCalendarEvents();
        const changed = syncChangedCalendarEvents();
        result = { success: true, message: `カレンダー同期完了`, deletedCount: deleted, changedCount: changed };
        break;
      }
      case "runAutoShiftPlanner": {
        requireAgentAuthFromBody(body);
        const flat = flattenBodyData(body);
        const targetDate = flat.date ? String(flat.date) : undefined;
        autoShiftPlannerTrigger(targetDate);
        result = { success: true, message: `自動シフト生成を実行しました (対象: ${targetDate || "30日先"})` };
        break;
      }

      default:
        result = {
          success: false,
          error: `不明なアクション: ${action}`,
          availableActions: [
            "webhook", "confirm",
            "create_worker", "update_worker",
            "create_line", "update_line",
            "create_proposal", "send_instruction",
            "sync_calendar",
            "getNewEmails", "getResponseEmails", "getAllUnprocessedEmails", "getWorkerRequestEmails",
            "markEmailProcessed", "getChatMessages",
            "sendDiscordMessage", "sendGmail", "sendInquiryEmail",
            "createCalendarEvent", "updateAssignment",
            "logAbsence", "logProposal",
            "updateWorkerNotes", "updateWorkerAvailability", "requestDaysOff",
            "updateLineInfo", "runAutoShiftPlanner",
            "getSettings", "updateSettings",
          ],
        };
    }
  } catch (error) {
    result = {
      success: false,
      error: (error as Error).message,
    };
    Logger.log(`POST エラー [${action}]: ${(error as Error).message}`);
  }

  return jsonResponse(result);
}

/** JSON レスポンスを生成 */
function jsonResponse(data: Record<string, unknown>): GoogleAppsScript.Content.TextOutput {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ══════════════════════════════════════════════════════════
// 認証ヘルパー
// ══════════════════════════════════════════════════════════

/** GET パラメータからエージェントAPIキーを検証 */
function requireAgentAuth(params: Record<string, string>): void {
  const apiKey = params.apiKey ?? "";
  if (!validateAgentApiKey(apiKey)) {
    throw new Error("認証エラー: 無効なAPIキーです");
  }
}

/** POST ボディからエージェントAPIキーを検証 */
function requireAgentAuthFromBody(body: Record<string, unknown>): void {
  const apiKey = String(body.apiKey ?? "");
  if (!validateAgentApiKey(apiKey)) {
    throw new Error("認証エラー: 無効なAPIキーです");
  }
}

/** 提案作成（エージェント経由の場合はproposalJsonを直接受け取る） */
function handleCreateProposalFromAgent(body: Record<string, unknown>): Record<string, unknown> {
  // 従来のOpenClaw経由の提案生成ではなく、VPSがAI生成済みの提案データを送信してくる
  if (body.apiKey && body.proposalJson) {
    requireAgentAuthFromBody(body);
    return agentLogProposal(body);
  }
  // フロントエンドからの手動提案作成（既存互換）
  return { success: false, error: "提案生成はVPSエージェント経由で行ってください。action=logProposal を使用してください。" };
}

// ══════════════════════════════════════════════════════════
// トリガー管理
// ══════════════════════════════════════════════════════════

/**
 * 初回セットアップ: トリガーを登録
 * VPSがスケジューリングを担当するため、最小限のトリガーのみ登録。
 * スクリプトエディタから手動で1回実行する。
 */
function installTriggers(): void {
  // 既存トリガーをすべて削除
  const existingTriggers = ScriptApp.getProjectTriggers();
  for (const trigger of existingTriggers) {
    ScriptApp.deleteTrigger(trigger);
  }

  // ── Gmail ラベリングトリガー (5分ごと) ──
  // 新着メールにラベルを付けるだけ（VPSエージェントがAPIでポーリングして処理する）
  ScriptApp.newTrigger("labelNewAbsenceEmails")
    .timeBased()
    .everyMinutes(5)
    .create();

  // ── カレンダー変更トリガー ──
  const calId = getShiftCalendarId();
  if (calId) {
    ScriptApp.newTrigger("onCalendarChange")
      .forUserCalendar(calId)
      .onEventUpdated()
      .create();
  }

  Logger.log("トリガーを登録しました（Gmail ラベリング + カレンダー変更のみ）");

  writeAuditLog({
    action: "INSTALL_TRIGGERS",
    actor: "admin",
    target: "system",
    detail: "トリガー登録完了: Gmail ラベリング(5min), Calendar変更検知。ハートビート等はVPSが担当。",
  });
}

/** トリガーの一覧表示（デバッグ用） */
function listTriggers(): void {
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    Logger.log(`${trigger.getHandlerFunction()} - ${trigger.getEventType()} - ${trigger.getTriggerSource()}`);
  }
}

/**
 * 初回セットアップ: スプレッドシートのシートを初期化
 * 全シートにヘッダーを設定する
 */
function initializeSheets(): void {
  // マスタスプレッドシートのシート作成
  getWorkersSheet();
  getLinesSheet();
  getWorkerSkillsSheet();
  getWorkerDraftsSheet();
  getLineDraftsSheet();

  // シフトスプレッドシートのシート作成
  getAssignmentsSheet();
  getAbsenceLogsSheet();
  getProposalLogsSheet();
  getApprovalLogsSheet();
  getConfirmationQueueSheet();
  getAuditLogsSheet();

  Logger.log("全シートを初期化しました");

  writeAuditLog({
    action: "INITIALIZE_SHEETS",
    actor: "admin",
    target: "system",
    detail: "スプレッドシート初期化完了",
  });
}

// ══════════════════════════════════════════════════════════
// HTML UI サービング
// ══════════════════════════════════════════════════════════

/**
 * HTML ページを返す
 * GAS HtmlService を使用してフロントエンド UI を配信する。
 * Vercel / Next.js の代わりに GAS 内で完結させる。
 */
function serveHtmlPage(page: string): GoogleAppsScript.HTML.HtmlOutput {
  const validPages: Record<string, string> = {
    chat: "page-chat",
    viewer: "page-viewer",
    confirm: "page-confirm",
  };

  const templateName = validPages[page] ?? "page-chat";

  try {
    const html = HtmlService.createHtmlOutputFromFile(templateName)
      .setTitle("シフト管理エージェント")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1.0");
    return html;
  } catch (e) {
    // テンプレートが見つからない場合のフォールバック
    const fallback = HtmlService.createHtmlOutput(
      `<html><body><h1>ページが見つかりません</h1><p>${page} は存在しないページです。</p><a href="?page=chat">チャットへ戻る</a></body></html>`
    ).setTitle("シフト管理エージェント");
    return fallback;
  }
}

/**
 * HTML テンプレートのインクルード用ヘルパー
 * HTML ファイル内で <?!= include('filename') ?> として使用する。
 */
function include(filename: string): string {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
