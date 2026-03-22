/**
 * Discord メッセージフォーマッター
 * Embed形式のメッセージ構築
 */

// カラー定数
const DISCORD_COLORS = {
  RED: 0xff4444,
  ORANGE: 0xff8800,
  YELLOW: 0xffcc00,
  GREEN: 0x00cc66,
  BLUE: 0x3366ff,
  PURPLE: 0x9933ff,
  GRAY: 0x888888,
} as const;

/**
 * 欠勤アラート用Embed
 * 緊急性に応じて赤 or オレンジ
 */
function formatAbsenceAlertEmbed(absence: AbsenceLog, impactSummary: string): DiscordEmbed {
  const typeLabel = absence.type === "absence" ? "欠勤" :
    absence.type === "tardiness" ? "遅刻" : "早退";

  return {
    title: `🚨 ${typeLabel}連絡受信`,
    description: `**${absence.workerName}** さんから${typeLabel}の連絡がありました。`,
    color: DISCORD_COLORS.RED,
    fields: [
      { name: "対象日", value: formatDateJapanese(parseDate(absence.date)), inline: true },
      { name: "種別", value: typeLabel, inline: true },
      { name: "届出元", value: absence.source, inline: true },
      { name: "理由", value: absence.reason || "記載なし" },
      { name: "影響分析", value: impactSummary },
      { name: "ステータス", value: "🤖 エージェントが代替案を自動生成中...", inline: false },
    ],
    footer: { text: `欠勤ID: ${absence.id}` },
    timestamp: nowTimestamp(),
  };
}

/**
 * 配置提案用Embed
 * 提案の選択肢を表示
 */
function formatProposalEmbed(
  proposalId: string,
  proposalSummary: string,
  options: string[]
): DiscordEmbed {
  const optionFields = options.map((opt, idx) => ({
    name: `案${idx + 1}`,
    value: opt,
    inline: false,
  }));

  return {
    title: "📋 配置提案",
    description: proposalSummary,
    color: DISCORD_COLORS.BLUE,
    fields: [
      ...optionFields,
      {
        name: "承認方法",
        value: `確認画面で承認/却下してください。\n提案ID: \`${proposalId}\``,
        inline: false,
      },
    ],
    footer: { text: `提案ID: ${proposalId}` },
    timestamp: nowTimestamp(),
  };
}

/**
 * ハートビートレポート用Embed
 * 巡回結果を構造的に表示
 */
function formatHeartbeatReportEmbed(report: {
  type: string;
  timestamp: string;
  summary: string;
  issues: { severity: string; message: string }[];
  recommendations: string[];
}): DiscordEmbed {
  const typeLabels: Record<string, string> = {
    pre_shift: "🌅 始業前チェック",
    patrol: "🔍 日中巡回",
    next_day_prep: "🌙 翌日準備",
  };

  // 問題がなければ緑、軽微なら黄、重大なら赤
  const hasUrgent = report.issues.some((i) => i.severity === "critical");
  const hasWarning = report.issues.some((i) => i.severity === "warning");
  const color = hasUrgent ? DISCORD_COLORS.RED :
    hasWarning ? DISCORD_COLORS.ORANGE : DISCORD_COLORS.GREEN;

  const issueText = report.issues.length === 0
    ? "✅ 問題なし"
    : report.issues.map((i) => {
      const icon = i.severity === "critical" ? "🔴" :
        i.severity === "warning" ? "🟡" : "ℹ️";
      return `${icon} ${i.message}`;
    }).join("\n");

  const recoText = report.recommendations.length === 0
    ? "特になし"
    : report.recommendations.map((r) => `• ${r}`).join("\n");

  return {
    title: typeLabels[report.type] ?? `📊 巡回レポート (${report.type})`,
    description: report.summary,
    color,
    fields: [
      { name: "検出された問題", value: issueText },
      { name: "推奨アクション", value: recoText },
    ],
    footer: { text: `巡回時刻: ${report.timestamp}` },
    timestamp: nowTimestamp(),
  };
}

/** 日次サマリー用Embed */
function formatDailySummaryEmbed(
  date: string,
  totalLines: number,
  coveredLines: number,
  totalWorkers: number,
  absences: number
): DiscordEmbed {
  const coverageRate = totalLines > 0
    ? Math.round((coveredLines / totalLines) * 100)
    : 0;

  const color = coverageRate >= 100 ? DISCORD_COLORS.GREEN :
    coverageRate >= 80 ? DISCORD_COLORS.YELLOW : DISCORD_COLORS.RED;

  return {
    title: `📊 日次シフトサマリー - ${formatDateJapanese(parseDate(date))}`,
    color,
    fields: [
      { name: "カバー率", value: `${coverageRate}%`, inline: true },
      { name: "ライン充足", value: `${coveredLines}/${totalLines}`, inline: true },
      { name: "出勤者数", value: `${totalWorkers}名`, inline: true },
      { name: "欠勤・遅刻", value: `${absences}件`, inline: true },
    ],
    timestamp: nowTimestamp(),
  };
}
