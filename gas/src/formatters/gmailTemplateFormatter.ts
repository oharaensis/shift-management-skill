/**
 * Gmail テンプレートフォーマッター
 * ワーカー向けメール本文の生成
 */

interface EmailBody {
  text: string;
  html: string;
}

/** 欠勤受領確認メール */
function formatAbsenceAcknowledgementEmail(absence: AbsenceLog, worker: Worker): EmailBody {
  const typeLabel = absence.type === "absence" ? "欠勤" :
    absence.type === "tardiness" ? "遅刻" : "早退";
  const dateStr = formatDateJapanese(parseDate(absence.date));

  const text = [
    `${worker.name} 様`,
    ``,
    `${typeLabel}のご連絡を受け付けました。`,
    ``,
    `【受領内容】`,
    `対象日: ${dateStr}`,
    `種別: ${typeLabel}`,
    `理由: ${absence.reason}`,
    ``,
    `シフトの調整を進めさせていただきます。`,
    `変更がありましたら改めてご連絡いたします。`,
    ``,
    `何かご不明な点がございましたらお知らせください。`,
    ``,
    `---`,
    `シフト管理エージェント`,
  ].join("\n");

  const html = `
    <div style="font-family: sans-serif; max-width: 600px;">
      <p>${worker.name} 様</p>
      <p>${typeLabel}のご連絡を受け付けました。</p>
      <table style="border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 4px 12px; font-weight: bold;">対象日</td><td style="padding: 4px 12px;">${dateStr}</td></tr>
        <tr><td style="padding: 4px 12px; font-weight: bold;">種別</td><td style="padding: 4px 12px;">${typeLabel}</td></tr>
        <tr><td style="padding: 4px 12px; font-weight: bold;">理由</td><td style="padding: 4px 12px;">${absence.reason}</td></tr>
      </table>
      <p>シフトの調整を進めさせていただきます。<br>変更がありましたら改めてご連絡いたします。</p>
      <p>何かご不明な点がございましたらお知らせください。</p>
      <hr style="margin-top: 24px;">
      <p style="color: #888; font-size: 12px;">シフト管理エージェント</p>
    </div>
  `;

  return { text, html };
}

/** シフト変更通知メール */
function formatShiftChangeEmail(
  worker: Worker,
  date: string,
  lineName: string,
  shift: string,
  changeType: string
): EmailBody {
  const dateStr = formatDateJapanese(parseDate(date));
  const shiftLabel = shift === "morning" ? "朝番 (6:00-14:00)" :
    shift === "afternoon" ? "昼番 (14:00-22:00)" :
      shift === "night" ? "夜番 (22:00-6:00)" : shift;

  const text = [
    `${worker.name} 様`,
    ``,
    `シフトの${changeType}をお知らせいたします。`,
    ``,
    `【配置内容】`,
    `日付: ${dateStr}`,
    `ライン: ${lineName}`,
    `シフト: ${shiftLabel}`,
    ``,
    `ご確認のほどよろしくお願いいたします。`,
    `ご質問がございましたらご連絡ください。`,
    ``,
    `---`,
    `シフト管理エージェント`,
  ].join("\n");

  const html = `
    <div style="font-family: sans-serif; max-width: 600px;">
      <p>${worker.name} 様</p>
      <p>シフトの<strong>${changeType}</strong>をお知らせいたします。</p>
      <table style="border-collapse: collapse; margin: 16px 0; border: 1px solid #ddd;">
        <tr style="background: #f5f5f5;"><td style="padding: 8px 16px; font-weight: bold;">日付</td><td style="padding: 8px 16px;">${dateStr}</td></tr>
        <tr><td style="padding: 8px 16px; font-weight: bold;">ライン</td><td style="padding: 8px 16px;">${lineName}</td></tr>
        <tr style="background: #f5f5f5;"><td style="padding: 8px 16px; font-weight: bold;">シフト</td><td style="padding: 8px 16px;">${shiftLabel}</td></tr>
      </table>
      <p>ご確認のほどよろしくお願いいたします。<br>ご質問がございましたらご連絡ください。</p>
      <hr style="margin-top: 24px;">
      <p style="color: #888; font-size: 12px;">シフト管理エージェント</p>
    </div>
  `;

  return { text, html };
}

/** ワーカー向け指示メール */
function formatWorkerInstructionEmail(
  worker: Worker,
  subject: string,
  instructionBody: string
): EmailBody {
  const text = [
    `${worker.name} 様`,
    ``,
    instructionBody,
    ``,
    `ご不明な点がございましたらお知らせください。`,
    ``,
    `---`,
    `シフト管理エージェント`,
  ].join("\n");

  const html = `
    <div style="font-family: sans-serif; max-width: 600px;">
      <p>${worker.name} 様</p>
      <div style="white-space: pre-wrap; margin: 16px 0;">${instructionBody.replace(/\n/g, "<br>")}</div>
      <p>ご不明な点がございましたらお知らせください。</p>
      <hr style="margin-top: 24px;">
      <p style="color: #888; font-size: 12px;">シフト管理エージェント</p>
    </div>
  `;

  return { text, html };
}

/** 管理者向け日次レポートメール */
function formatDailyReportEmail(
  date: string,
  coverageData: { lineName: string; required: number; assigned: number; workers: string[] }[],
  absences: AbsenceLog[],
  pendingProposals: ProposalLog[]
): EmailBody {
  const dateStr = formatDateJapanese(parseDate(date));

  const coverageText = coverageData.map((c) => {
    const status = c.assigned >= c.required ? "✅" : "⚠️";
    return `${status} ${c.lineName}: ${c.assigned}/${c.required}名 (${c.workers.join(", ") || "未配置"})`;
  }).join("\n");

  const absenceText = absences.length === 0
    ? "なし"
    : absences.map((a) => `- ${a.workerName}: ${a.type} (${a.reason})`).join("\n");

  const proposalText = pendingProposals.length === 0
    ? "なし"
    : pendingProposals.map((p) => `- [${p.id}] ${p.type} (${p.status})`).join("\n");

  const text = [
    `【日次シフトレポート】${dateStr}`,
    ``,
    `■ ライン配置状況`,
    coverageText,
    ``,
    `■ 欠勤・遅刻`,
    absenceText,
    ``,
    `■ 未処理提案`,
    proposalText,
  ].join("\n");

  return { text, html: `<pre style="font-family: sans-serif;">${text}</pre>` };
}
