/**
 * Discord Webhook サービス
 * 提案・アラート・ハートビートレポートをDiscordへ送信
 */

interface DiscordEmbed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
  timestamp?: string;
}

interface DiscordWebhookPayload {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: DiscordEmbed[];
}

/** Discord Webhook へメッセージ送信 */
function sendDiscordMessage(payload: DiscordWebhookPayload, urgent: boolean = false): string {
  const webhookUrl = urgent ? getDiscordUrgentWebhookUrl() : getDiscordWebhookUrl();

  if (!webhookUrl) {
    Logger.log("Discord Webhook URL が未設定です");
    return "";
  }

  // デフォルトのユーザー名とアバター
  if (!payload.username) {
    payload.username = "シフト管理エージェント";
  }

  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(webhookUrl, options);
  const responseCode = response.getResponseCode();

  if (responseCode !== 200 && responseCode !== 204) {
    Logger.log(`Discord送信エラー: ${responseCode} - ${response.getContentText()}`);
    throw new Error(`Discord Webhook 送信失敗: HTTP ${responseCode}`);
  }

  // 監査ログ記録
  writeAuditLog({
    action: "SEND_DISCORD",
    actor: "agent",
    target: urgent ? "urgent_channel" : "default_channel",
    detail: payload.content ?? payload.embeds?.[0]?.title ?? "メッセージ送信",
  });

  return response.getContentText();
}

/** 欠勤アラートをDiscordに送信 */
function sendAbsenceAlert(absence: AbsenceLog, impactSummary: string): void {
  const embed = formatAbsenceAlertEmbed(absence, impactSummary);
  sendDiscordMessage({ embeds: [embed] }, true);
}

/** 配置提案をDiscordに送信 */
function sendProposalToDiscord(proposalId: string, proposalSummary: string, options: string[]): void {
  const embed = formatProposalEmbed(proposalId, proposalSummary, options);
  sendDiscordMessage({ embeds: [embed] });
}

/** ハートビートレポートをDiscordに送信 */
function sendHeartbeatReport(report: {
  type: string;
  timestamp: string;
  summary: string;
  issues: { severity: string; message: string }[];
  recommendations: string[];
}): void {
  const embed = formatHeartbeatReportEmbed(report);

  // 問題がある場合は緊急チャンネルにも送信
  const hasUrgentIssues = report.issues.some((i) => i.severity === "critical");
  sendDiscordMessage({ embeds: [embed] }, hasUrgentIssues);
}

/** 汎用テキストメッセージ送信 */
function sendDiscordText(text: string, urgent: boolean = false): void {
  sendDiscordMessage({ content: text }, urgent);
}

/** 管理者承認通知 */
function sendApprovalNotification(
  proposalId: string,
  action: string,
  approvedBy: string,
  comment: string
): void {
  const color = action === "approve" ? 0x00ff00 : 0xff0000;
  const actionLabel = action === "approve" ? "承認" : "却下";

  const embed: DiscordEmbed = {
    title: `📋 提案${actionLabel}通知`,
    description: `提案ID: ${proposalId}`,
    color,
    fields: [
      { name: "アクション", value: actionLabel, inline: true },
      { name: "承認者", value: approvedBy, inline: true },
      { name: "コメント", value: comment || "なし" },
    ],
    timestamp: nowTimestamp(),
  };

  sendDiscordMessage({ embeds: [embed] });
}
