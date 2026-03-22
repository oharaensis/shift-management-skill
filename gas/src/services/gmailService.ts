/**
 * Gmail サービス
 * ワーカーへの通知送信、欠勤メール検索など
 */

interface EmailParams {
  to: string;
  subject: string;
  body: string;
  htmlBody?: string;
  cc?: string;
  bcc?: string;
  name?: string;
  replyTo?: string;
}

/** メール送信 */
function sendEmail(params: EmailParams): void {
  const options: GoogleAppsScript.Mail.MailAdvancedParameters = {
    name: params.name ?? "シフト管理エージェント",
    htmlBody: params.htmlBody,
    cc: params.cc,
    bcc: params.bcc,
    replyTo: params.replyTo ?? getManagerEmail(),
  };

  GmailApp.sendEmail(params.to, params.subject, params.body, options);

  // 監査ログ記録
  writeAuditLog({
    action: "SEND_EMAIL",
    actor: "agent",
    target: params.to,
    detail: `件名: ${params.subject}`,
  });
}

/** 欠勤通知の受領確認メールを送信 */
function sendAbsenceAcknowledgement(absence: AbsenceLog): void {
  const worker = getWorkerById(absence.workerId);
  if (!worker || !worker.email) {
    Logger.log(`ワーカーのメールアドレスが見つかりません: ${absence.workerId}`);
    return;
  }

  const body = formatAbsenceAcknowledgementEmail(absence, worker);

  sendEmail({
    to: worker.email,
    subject: `【受領済】${formatDateJapanese(parseDate(absence.date))} ${absence.type === "absence" ? "欠勤" : absence.type === "tardiness" ? "遅刻" : "早退"}連絡`,
    body: body.text,
    htmlBody: body.html,
  });
}

/** シフト変更通知メールを送信 */
function sendShiftChangeNotification(
  workerId: string,
  date: string,
  lineName: string,
  shift: string,
  changeType: "new" | "changed" | "cancelled"
): void {
  const worker = getWorkerById(workerId);
  if (!worker || !worker.email) return;

  const typeLabel = changeType === "new" ? "新規配置" :
    changeType === "changed" ? "配置変更" : "配置取消";

  const body = formatShiftChangeEmail(worker, date, lineName, shift, typeLabel);

  sendEmail({
    to: worker.email,
    subject: `【${typeLabel}】${formatDateJapanese(parseDate(date))} ${lineName}`,
    body: body.text,
    htmlBody: body.html,
  });
}

/**
 * 欠勤・遅刻メールを検索する
 * 指定ラベルが付いたメール、または件名パターンで検索
 */
function searchAbsenceEmails(sinceMinutes: number = 10): GoogleAppsScript.Gmail.GmailMessage[] {
  const label = getAbsenceMailLabel();
  const results: GoogleAppsScript.Gmail.GmailMessage[] = [];

  // ラベルで検索
  const labelObj = GmailApp.getUserLabelByName(label);
  if (labelObj) {
    const threads = labelObj.getThreads(0, 20);
    for (const thread of threads) {
      const messages = thread.getMessages();
      for (const msg of messages) {
        if (!msg.isStarred()) {
          // 未処理のメッセージのみ
          const msgDate = msg.getDate() as unknown as Date;
          const cutoff = new Date(Date.now() - sinceMinutes * 60 * 1000);
          if (msgDate >= cutoff) {
            results.push(msg);
          }
        }
      }
    }
  }

  // 件名パターンでも検索（ラベルがない場合のフォールバック）
  // 「欠勤」「休みます」「遅刻」「遅れます」「早退」などのキーワード
  const query = `is:unread -is:starred newer_than:1h (subject:欠勤 OR subject:休みます OR subject:遅刻 OR subject:遅れます OR subject:早退)`;
  const threads = GmailApp.search(query, 0, 10);
  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const msg of messages) {
      // 重複除去
      if (!results.some((r) => r.getId() === msg.getId())) {
        results.push(msg);
      }
    }
  }

  return results;
}

/**
 * エージェント専用メールアドレス宛の全未処理メールを取得
 * ラベルやキーワードに依存せず、未スターの受信メールをすべて返す
 * VPS側のAIが内容を読んで分類・判断する前提
 */
function searchAllUnprocessedEmails(sinceMinutes: number = 60): GoogleAppsScript.Gmail.GmailMessage[] {
  const results: GoogleAppsScript.Gmail.GmailMessage[] = [];

  try {
    // 受信トレイの未読 + 既読だが未スター（未処理）のメールを取得
    const query = `in:inbox -is:starred newer_than:${Math.ceil(sinceMinutes / 60)}h`;
    const threads = GmailApp.search(query, 0, 50);

    for (const thread of threads) {
      const messages = thread.getMessages();
      for (const msg of messages) {
        if (!msg.isStarred()) {
          const msgDate = msg.getDate() as unknown as Date;
          const cutoff = new Date(Date.now() - sinceMinutes * 60 * 1000);
          if (msgDate >= cutoff) {
            results.push(msg);
          }
        }
      }
    }
  } catch (e) {
    Logger.log(`全メール取得エラー: ${(e as Error).message}`);
  }

  return results;
}

/**
 * ワーカーからの勤務希望メールを検索する
 * 有給申請、シフト変更、勤務可能日変更、希望休など
 * shift-worker-request ラベル + キーワードフォールバック
 */
function searchWorkerRequestEmails(sinceMinutes: number = 60): GoogleAppsScript.Gmail.GmailMessage[] {
  const label = getWorkerRequestMailLabel();
  const results: GoogleAppsScript.Gmail.GmailMessage[] = [];

  // ラベルで検索
  const labelObj = GmailApp.getUserLabelByName(label);
  if (labelObj) {
    const threads = labelObj.getThreads(0, 20);
    for (const thread of threads) {
      const messages = thread.getMessages();
      for (const msg of messages) {
        if (!msg.isStarred()) {
          const msgDate = msg.getDate() as unknown as Date;
          const cutoff = new Date(Date.now() - sinceMinutes * 60 * 1000);
          if (msgDate >= cutoff) {
            results.push(msg);
          }
        }
      }
    }
  }

  // キーワードフォールバック（ラベルがない場合）
  const query = `is:unread -is:starred newer_than:2h (subject:有給 OR subject:希望休 OR subject:休みたい OR subject:勤務変更 OR subject:シフト変更 OR subject:出勤できない OR subject:曜日変更 OR subject:介護 OR subject:通院 OR subject:育児 OR body:有給 OR body:希望休 OR body:出勤できなくなり)`;
  const threads = GmailApp.search(query, 0, 10);
  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const msg of messages) {
      if (!results.some((r) => r.getId() === msg.getId())) {
        results.push(msg);
      }
    }
  }

  return results;
}

/** メッセージを処理済みとしてマーク（スターを付ける） */
function markMessageAsProcessed(message: GoogleAppsScript.Gmail.GmailMessage): void {
  message.star();
}

/**
 * 出勤打診への返信メールを検索する
 * shift-response ラベルが付いた未処理（未スター）メールを取得
 */
function searchResponseEmails(sinceMinutes: number = 30): GoogleAppsScript.Gmail.GmailMessage[] {
  const label = getResponseMailLabel();
  const results: GoogleAppsScript.Gmail.GmailMessage[] = [];

  const labelObj = GmailApp.getUserLabelByName(label);
  if (labelObj) {
    const threads = labelObj.getThreads(0, 20);
    for (const thread of threads) {
      const messages = thread.getMessages();
      for (const msg of messages) {
        if (!msg.isStarred()) {
          const msgDate = msg.getDate() as unknown as Date;
          const cutoff = new Date(Date.now() - sinceMinutes * 60 * 1000);
          if (msgDate >= cutoff) {
            results.push(msg);
          }
        }
      }
    }
  }

  // 件名パターンでもフォールバック検索（出勤打診への返信）
  const query = `is:unread -is:starred newer_than:1h (subject:Re: 出勤打診 OR subject:出勤可能 OR subject:対応可能)`;
  const threads = GmailApp.search(query, 0, 10);
  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const msg of messages) {
      if (!results.some((r) => r.getId() === msg.getId())) {
        results.push(msg);
      }
    }
  }

  return results;
}

/**
 * メールの内容から欠勤情報を抽出する（簡易パース）
 * VPSエージェントによる詳細分析の前段階として基本情報を取得
 */
function parseAbsenceEmailBasic(message: GoogleAppsScript.Gmail.GmailMessage): {
  senderEmail: string;
  senderName: string;
  subject: string;
  body: string;
  date: Date;
  messageId: string;
} {
  return {
    senderEmail: message.getFrom(),
    senderName: extractNameFromEmail(message.getFrom()),
    subject: message.getSubject(),
    body: message.getPlainBody(),
    date: message.getDate() as unknown as Date,
    messageId: message.getId(),
  };
}

/** メールアドレスから名前部分を抽出 (例: "田中太郎 <tanaka@example.com>" → "田中太郎") */
function extractNameFromEmail(fromField: string): string {
  const match = fromField.match(/^(.+?)\s*<.+>$/);
  return match ? match[1].replace(/"/g, "").trim() : fromField;
}

/** メール下書きを作成（送信せずに下書きフォルダに保存） */
function createEmailDraft(params: EmailParams): string {
  const draft = GmailApp.createDraft(
    params.to,
    params.subject,
    params.body,
    {
      name: params.name ?? "シフト管理エージェント",
      htmlBody: params.htmlBody,
      cc: params.cc,
      bcc: params.bcc,
      replyTo: params.replyTo ?? getManagerEmail(),
    }
  );

  writeAuditLog({
    action: "CREATE_EMAIL_DRAFT",
    actor: "agent",
    target: params.to,
    detail: `件名: ${params.subject}`,
  });

  return draft.getId();
}

/**
 * 出勤打診メールを送信または下書き作成
 * AUTO_SEND_INQUIRY 設定に従って動作を切り替え
 */
function sendOrDraftInquiryEmail(params: EmailParams): { mode: string; draftId?: string } {
  if (isAutoSendInquiryEnabled()) {
    sendEmail(params);
    return { mode: "sent" };
  } else {
    const draftId = createEmailDraft(params);
    return { mode: "draft", draftId };
  }
}

/** 管理者への報告メールを送信 */
function sendManagerReport(subject: string, body: string, htmlBody?: string): void {
  const managerEmail = getManagerEmail();
  if (!managerEmail) {
    Logger.log("MANAGER_EMAIL が未設定のため管理者レポートを送信できません");
    return;
  }

  sendEmail({
    to: managerEmail,
    subject: `【シフト管理】${subject}`,
    body,
    htmlBody,
  });
}
