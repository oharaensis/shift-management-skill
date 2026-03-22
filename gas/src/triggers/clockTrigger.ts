/**
 * 時間ベーストリガー
 * 朝の準備（始業前チェック）とシフト終了処理を定時実行
 */

/**
 * 朝の準備トリガー (6:00)
 * - 当日の配置状況を最終確認
 * - 欠員がある場合はアラートを送信
 * - カレンダーとの同期を実行
 */
function morningPrepTrigger(): void {
  const today = toDateString();

  writeAuditLog({
    action: "MORNING_PREP_START",
    actor: "trigger",
    target: today,
    detail: "朝の準備トリガー実行開始",
  });

  try {
    // 1. 当日のカバレッジ状況をチェック
    const coverage = validateLineCoverage(today);
    const uncoveredLines = coverage.filter((c) => !c.isCovered);

    // 2. カレンダー同期
    executeSyncCalendarAssignments(today);
    executeSyncCancelledAssignments(today);

    // 3. 日次サマリーをDiscordに送信
    const totalWorkers = coverage.reduce((sum, c) => sum + c.assigned, 0);
    const absences = getAbsenceLogsByDate(today);

    const summaryEmbed = formatDailySummaryEmbed(
      today,
      coverage.length,
      coverage.filter((c) => c.isCovered).length,
      totalWorkers,
      absences.length
    );
    sendDiscordMessage({ embeds: [summaryEmbed] });

    // 4. 欠員がある場合は緊急アラート
    if (uncoveredLines.length > 0) {
      const alertText = uncoveredLines.map((c) =>
        `⚠️ **${c.lineName}**: ${c.assigned}/${c.required}名 (不足${c.shortage}名)`
      ).join("\n");

      sendDiscordText(
        `🚨 **当日の欠員アラート** (${formatDateJapanese(new Date())})\n\n${alertText}\n\n対応が必要です。`,
        true
      );

      // 配置提案の自動生成はVPS側のOpenClawが担当
      // GASはアラート通知のみ行う
    }

    // 5. 管理者メール
    const pendingProposals = getPendingProposals();
    const reportBody = formatDailyReportEmail(
      today,
      coverage.map((c) => ({
        lineName: c.lineName,
        required: c.required,
        assigned: c.assigned,
        workers: getAssignmentsByDate(today)
          .filter((a) => a.lineId === c.lineId && a.status !== "cancelled")
          .map((a) => a.workerName),
      })),
      absences,
      pendingProposals
    );
    sendManagerReport(`日次レポート ${formatDateJapanese(new Date())}`, reportBody.text, reportBody.html);

    writeAuditLog({
      action: "MORNING_PREP_COMPLETE",
      actor: "trigger",
      target: today,
      detail: `朝の準備完了: 欠員ライン=${uncoveredLines.length}件`,
    });

  } catch (error) {
    Logger.log(`朝の準備エラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "MORNING_PREP_ERROR",
      actor: "trigger",
      target: today,
      detail: (error as Error).message,
    });
  }
}

/**
 * リマインドメールトリガー (22:00)
 * - 翌日の配置が確定しているワーカーにリマインドメールを送信
 * - workers シートの reminderEnabled が "true" のワーカーのみ対象
 */
function reminderMailTrigger(): void {
  // スクリプトプロパティで無効化されている場合はスキップ
  if (!isReminderMailEnabled()) {
    Logger.log("リマインドメールは無効化されています（REMINDER_MAIL_ENABLED=false）");
    return;
  }

  const tomorrow = toDateString(addDays(new Date(), 1));

  writeAuditLog({
    action: "REMINDER_MAIL_START",
    actor: "trigger",
    target: tomorrow,
    detail: "リマインドメールトリガー実行開始",
  });

  try {
    const assignments = getAssignmentsByDate(tomorrow)
      .filter((a) => a.status === "confirmed" || a.status === "changed");
    const allWorkers = getAllWorkers();

    // ワーカーごとに配置をグループ化
    const workerAssignments: Record<string, { worker: Worker; assignments: DailyAssignment[] }> = {};

    for (const a of assignments) {
      if (!workerAssignments[a.workerId]) {
        const worker = allWorkers.find((w) => w.id === a.workerId);
        if (!worker) continue;
        workerAssignments[a.workerId] = { worker, assignments: [] };
      }
      workerAssignments[a.workerId].assignments.push(a);
    }

    let sentCount = 0;
    let skippedCount = 0;

    for (const workerId of Object.keys(workerAssignments)) {
      const { worker, assignments: wa } = workerAssignments[workerId];

      // reminderEnabled チェック（未設定 or "false" はスキップ）
      if (worker.reminderEnabled !== "true") {
        skippedCount++;
        continue;
      }

      if (!worker.email) {
        skippedCount++;
        continue;
      }

      // メール本文を組み立て
      const shiftMap: Record<string, string> = { morning: "午前 (6:00-14:00)", afternoon: "午後 (14:00-22:00)", night: "夜勤 (22:00-6:00)" };
      const scheduleLines = wa.map((a) =>
        `  ・${a.lineName} — ${shiftMap[a.shift] ?? a.shift}`
      ).join("\n");

      const tomorrowDate = parseDate(tomorrow);
      const dateLabel = formatDateJapanese(tomorrowDate);

      const body = `${worker.name} 様\n\nお疲れ様です。明日の勤務予定をお知らせします。\n\n【${dateLabel}の勤務】\n${scheduleLines}\n\n持ち物や注意事項がある場合は、ラインの掲示板をご確認ください。\nご不明点があればご連絡ください。\n\nよろしくお願いいたします。`;

      try {
        sendEmail({
          to: worker.email,
          subject: `【明日の勤務】${dateLabel} ${worker.name}さん`,
          body,
        });
        sentCount++;
      } catch (mailErr) {
        Logger.log(`リマインドメール送信エラー [${worker.name}]: ${(mailErr as Error).message}`);
      }
    }

    writeAuditLog({
      action: "REMINDER_MAIL_COMPLETE",
      actor: "trigger",
      target: tomorrow,
      detail: `リマインドメール完了: 送信=${sentCount}件, スキップ=${skippedCount}件`,
    });

  } catch (error) {
    Logger.log(`リマインドメールエラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "REMINDER_MAIL_ERROR",
      actor: "trigger",
      target: tomorrow,
      detail: (error as Error).message,
    });
  }
}

/**
 * 自動シフト生成トリガー (5:00)
 * - 30日先の日付に対して自動でシフトを組む
 * - ワーカーのスキル・勤務可能日・希望休を考慮
 * - ライン優先度順に配置し、結果をDiscord通知
 * - 既に配置済みの日はスキップ
 */
function autoShiftPlannerTrigger(overrideDate?: string): void {
  // スクリプトプロパティで無効化されている場合はスキップ
  if (!isAutoShiftPlannerEnabled()) {
    Logger.log("自動シフト生成は無効化されています（AUTO_SHIFT_PLANNER_ENABLED=false）");
    return;
  }

  const targetDate = overrideDate || toDateString(addDays(new Date(), 30));
  const targetDay = parseDate(targetDate);
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const dayOfWeek = weekdays[targetDay.getDay()];

  writeAuditLog({
    action: "AUTO_SHIFT_PLAN_START",
    actor: "trigger",
    target: targetDate,
    detail: `自動シフト生成開始: ${targetDate} (${dayOfWeek})`,
  });

  try {
    // 土日はスキップ
    if (dayOfWeek === "土" || dayOfWeek === "日") {
      writeAuditLog({
        action: "AUTO_SHIFT_PLAN_SKIP",
        actor: "trigger",
        target: targetDate,
        detail: `${dayOfWeek}曜日のためスキップ`,
      });
      return;
    }

    // 既に配置がある日はスキップ
    const existingAssignments = getAssignmentsByDate(targetDate)
      .filter((a) => a.status !== "cancelled");
    if (existingAssignments.length > 0) {
      writeAuditLog({
        action: "AUTO_SHIFT_PLAN_SKIP",
        actor: "trigger",
        target: targetDate,
        detail: `既に${existingAssignments.length}件の配置があるためスキップ`,
      });
      return;
    }

    // データ収集
    const workers = getActiveWorkers();
    const lines = getActiveLines().sort((a, b) => Number(a.priority) - Number(b.priority));
    const allSkills = workers.map((w) => ({
      workerId: w.id,
      skills: getSkillsByWorkerId(w.id),
    }));

    // 希望休チェック
    const absenceLogs = getAbsenceLogsByDate(targetDate);
    const plannedLeaveWorkerIds = new Set(
      absenceLogs
        .filter((a) => a.type === "planned_leave" && a.status !== "cancelled")
        .map((a) => a.workerId)
    );

    // 当日出勤可能なワーカーを絞り込む
    const availableWorkers = workers.filter((w) => {
      if (plannedLeaveWorkerIds.has(w.id)) return false;
      const days = w.availableDays.split(",").map((d) => d.trim());
      return days.includes(dayOfWeek);
    });

    // スキルマップ: workerId → skillName[]
    const workerSkillMap: Record<string, string[]> = {};
    for (const ws of allSkills) {
      workerSkillMap[ws.workerId] = ws.skills.map((s) => s.skillName);
    }

    // 配置結果
    const newAssignments: DailyAssignment[] = [];
    // 時間帯別の配置済みワーカー管理（同一時間帯の重複防止）
    const assignedByShift: Record<string, Set<string>> = {
      morning: new Set<string>(),
      afternoon: new Set<string>(),
      night: new Set<string>(),
    };
    const warnings: string[] = [];

    // Phase 1: 優先度順にラインへ配置
    for (const line of lines) {
      const requiredSkills = line.requiredSkills
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s);
      const targetCount = Number(line.requiredWorkers) || 3;
      const shift = "morning"; // 現在は全てmorning固定

      // このラインにスキルマッチする、同一時間帯に未配置のワーカーを検索
      const candidates = availableWorkers
        .filter((w) => !assignedByShift[shift].has(w.id))
        .filter((w) => {
          if (requiredSkills.length === 0) return true;
          const skills = workerSkillMap[w.id] || [];
          return requiredSkills.some((req) => skills.includes(req));
        })
        // 正社員優先、次にパート、最後に派遣
        .sort((a, b) => {
          const order: Record<string, number> = { "正社員": 1, "パート": 2, "派遣": 3 };
          return (order[a.employmentType] || 9) - (order[b.employmentType] || 9);
        });

      const assignCount = Math.min(targetCount, candidates.length);

      for (let i = 0; i < assignCount; i++) {
        const worker = candidates[i];
        const assignmentId = generateAssignmentId();
        const assignment: DailyAssignment = {
          id: assignmentId,
          date: targetDate,
          lineId: line.id,
          lineName: line.name,
          workerId: worker.id,
          workerName: worker.name,
          shift,
          status: "confirmed",
          proposalId: "",
          calendarEventId: "",
          createdAt: nowTimestamp(),
          updatedAt: nowTimestamp(),
        };

        createAssignment(assignment);

        // カレンダーイベント作成
        try {
          const eventId = createAssignmentEvent(assignment);
          assignment.calendarEventId = eventId;
          updateAssignment(assignment);
        } catch (calErr) {
          Logger.log(`カレンダー作成エラー [${worker.name}]: ${(calErr as Error).message}`);
        }

        newAssignments.push(assignment);
        assignedByShift[shift].add(worker.id);
      }

      // 警告チェック
      const minRequired = Number(line.minWorkers) || targetCount;
      if (assignCount < minRequired) {
        if (line.flexibleStaffing === "false") {
          warnings.push(`🔴 **${line.name}**: ${assignCount}/${targetCount}名 — flexibleStaffing=false、ライン停止リスク`);
        } else {
          // capacityTable から稼働率を取得
          let capacityPct = "不明";
          try {
            const ct = JSON.parse(line.capacityTable || "{}");
            capacityPct = ct[String(assignCount)] ? `${ct[String(assignCount)]}%` : "不明";
          } catch (_) { /* ignore */ }
          warnings.push(`🟡 **${line.name}**: ${assignCount}/${targetCount}名（稼働率: ${capacityPct}）`);
        }
      }
    }

    // Discord通知
    const dateLabel = formatDateJapanese(targetDay);
    const lineGroups: Record<string, string[]> = {};
    for (const a of newAssignments) {
      if (!lineGroups[a.lineName]) lineGroups[a.lineName] = [];
      lineGroups[a.lineName].push(a.workerName);
    }

    const assignmentText = Object.entries(lineGroups)
      .map(([lineName, names]) => `  [${lineName}] ${names.join(", ")}`)
      .join("\n");

    const warningText = warnings.length > 0
      ? `\n\n⚠️ **注意事項**\n${warnings.join("\n")}`
      : "";

    // 全時間帯で一度も配置されなかったワーカー
    const allAssignedIds = new Set<string>();
    for (const ids of Object.values(assignedByShift)) {
      ids.forEach((id) => allAssignedIds.add(id));
    }
    const unassignedWorkers = availableWorkers
      .filter((w) => !allAssignedIds.has(w.id))
      .map((w) => w.name);
    const unassignedText = unassignedWorkers.length > 0
      ? `\n\n📌 未配置: ${unassignedWorkers.join(", ")}`
      : "";

    sendDiscordMessage({
      embeds: [{
        title: `📅 自動シフト生成: ${dateLabel} (${dayOfWeek})`,
        description: `**配置 (${newAssignments.length}名)**\n${assignmentText}${warningText}${unassignedText}\n\n変更が必要な場合はお知らせください。`,
        color: warnings.length > 0 ? 16750848 : 3066993,
        footer: { text: "自動生成 — 30日先シフト計画" },
      }],
    });

    writeAuditLog({
      action: "AUTO_SHIFT_PLAN_COMPLETE",
      actor: "trigger",
      target: targetDate,
      detail: `自動シフト生成完了: ${newAssignments.length}名配置, 警告${warnings.length}件`,
    });

  } catch (error) {
    Logger.log(`自動シフト生成エラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "AUTO_SHIFT_PLAN_ERROR",
      actor: "trigger",
      target: targetDate,
      detail: (error as Error).message,
    });
    // エラー時もDiscord通知
    try {
      sendDiscordText(
        `🚨 自動シフト生成エラー (${targetDate})\n${(error as Error).message}`,
        true
      );
    } catch (_) { /* ignore */ }
  }
}

/**
 * シフト終了トリガー (18:00)
 * - 当日の実績を確定
 * - 期限切れ提案の処理
 * - 翌日以降の配置状況をプレチェック
 */
function shiftCloseTrigger(): void {
  const today = toDateString();

  writeAuditLog({
    action: "SHIFT_CLOSE_START",
    actor: "trigger",
    target: today,
    detail: "シフト終了トリガー実行開始",
  });

  try {
    // 1. 当日の配置を「完了」に更新
    const todayAssignments = getAssignmentsByDate(today)
      .filter((a) => a.status === "confirmed");

    for (const assignment of todayAssignments) {
      assignment.status = "completed";
      assignment.updatedAt = nowTimestamp();
      updateAssignment(assignment);
    }

    // 2. 期限切れ提案を処理
    const pendingProposals = getPendingProposals();
    const now = new Date();
    for (const proposal of pendingProposals) {
      const createdAt = new Date(proposal.createdAt);
      const hoursSinceCreation = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);

      // 24時間以上未処理の提案は期限切れに
      if (hoursSinceCreation > 24) {
        proposal.status = "expired";
        updateProposalLog(proposal);
        writeAuditLog({
          action: "PROPOSAL_EXPIRED",
          actor: "trigger",
          target: proposal.id,
          detail: `提案期限切れ (${Math.round(hoursSinceCreation)}時間経過)`,
        });
      }
    }

    // 3. 翌日のプレチェック
    const tomorrow = toDateString(addDays(new Date(), 1));
    const tomorrowCoverage = validateLineCoverage(tomorrow);
    const tomorrowUncovered = tomorrowCoverage.filter((c) => !c.isCovered);

    if (tomorrowUncovered.length > 0) {
      const alertText = tomorrowUncovered.map((c) =>
        `⚠️ ${c.lineName}: ${c.assigned}/${c.required}名`
      ).join("\n");

      sendDiscordText(
        `📋 **明日のシフト状況** (${formatDateJapanese(parseDate(tomorrow))})\n\n${alertText}\n\n欠員があります。確認してください。`
      );
    }

    writeAuditLog({
      action: "SHIFT_CLOSE_COMPLETE",
      actor: "trigger",
      target: today,
      detail: `シフト終了処理完了: 確定=${todayAssignments.length}件, 翌日欠員=${tomorrowUncovered.length}件`,
    });

  } catch (error) {
    Logger.log(`シフト終了エラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "SHIFT_CLOSE_ERROR",
      actor: "trigger",
      target: today,
      detail: (error as Error).message,
    });
  }
}
