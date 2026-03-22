/**
 * カレンダーイベント変更トリガー
 * Google Calendar上での手動変更を検出してスプレッドシートに同期
 *
 * 対応する変更:
 *   - イベント削除 → 配置を cancelled に
 *   - イベントの時間変更 → shift を更新
 *   - イベントのタイトル変更 → 検出してログ記録
 */

/**
 * カレンダー変更検出のメインエントリポイント
 * EventUpdated トリガーから呼び出される
 */
function onCalendarChange(e: GoogleAppsScript.Events.CalendarEventUpdated): void {
  writeAuditLog({
    action: "CALENDAR_TRIGGER_START",
    actor: "trigger",
    target: e.calendarId,
    detail: "カレンダー変更トリガー実行",
  });

  try {
    // 1. 削除されたイベントを検出（スプレッドシートからの逆引き）
    const deletedCount = syncDeletedCalendarEvents();

    // 2. 変更されたイベントを検出（最近更新されたイベント）
    const changedCount = syncChangedCalendarEvents();

    if (deletedCount > 0 || changedCount > 0) {
      writeAuditLog({
        action: "CALENDAR_TRIGGER_COMPLETE",
        actor: "trigger",
        target: e.calendarId,
        detail: `カレンダー同期完了: 削除=${deletedCount}件, 変更=${changedCount}件`,
      });
    }

  } catch (error) {
    Logger.log(`カレンダートリガーエラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "CALENDAR_TRIGGER_ERROR",
      actor: "trigger",
      target: e.calendarId,
      detail: (error as Error).message,
    });
  }
}

/**
 * 削除されたカレンダーイベントを検出してスプレッドシートを更新
 * confirmed 状態でカレンダーイベントIDを持つ配置について、
 * そのイベントが存在しなければ cancelled にする
 */
function syncDeletedCalendarEvents(): number {
  const cal = getShiftCalendar();
  let cancelledCount = 0;

  // 過去7日〜未来60日の confirmed 配置で calendarEventId を持つものを取得
  const pastDate = addDays(new Date(), -7);
  const futureDate = addDays(new Date(), 60);
  const pastDateStr = toDateString(pastDate);
  const futureDateStr = toDateString(futureDate);
  const allAssignments = getAssignmentsByDateRange(pastDateStr, futureDateStr)
    .filter((a) => a.status === "confirmed" && a.calendarEventId);

  if (allAssignments.length === 0) return 0;

  // カレンダーから実在するイベントIDのセットを構築
  // getEventById はゴミ箱のイベントも返すため、getEvents で実際に表示されているものだけ取得
  const startOfRange = new Date(pastDate);
  startOfRange.setHours(0, 0, 0, 0);
  const endOfRange = new Date(futureDate);
  endOfRange.setHours(23, 59, 59, 999);

  const existingEvents = cal.getEvents(startOfRange, endOfRange);
  const existingEventIds = new Set(existingEvents.map((ev) => ev.getId()));

  for (const assignment of allAssignments) {
    if (!existingEventIds.has(assignment.calendarEventId)) {
      // カレンダーに存在しない → 配置をキャンセル
      assignment.status = "cancelled";
      assignment.updatedAt = nowTimestamp();
      updateAssignment(assignment);
      cancelledCount++;

      writeAuditLog({
        action: "CALENDAR_DELETE_SYNC",
        actor: "calendar",
        target: assignment.id,
        detail: `カレンダー削除検出: ${assignment.workerName} @ ${assignment.lineName} (${assignment.date})`,
      });

      Logger.log(`カレンダー削除同期: ${assignment.id} ${assignment.workerName} ${assignment.date}`);
    }
  }

  if (cancelledCount > 0) {
    // Discord に通知
    sendDiscordText(
      `📅 **カレンダー同期**: ${cancelledCount}件の配置がカレンダーから削除されたためキャンセルしました。\nガントチャートに反映済みです。`
    );
  }

  return cancelledCount;
}

/**
 * 変更されたカレンダーイベントを検出してスプレッドシートを更新
 * 時間変更 → shift を更新
 */
function syncChangedCalendarEvents(): number {
  const changedEvents = getRecentCalendarChanges(15);
  let changedCount = 0;

  for (const event of changedEvents) {
    const description = event.getDescription() ?? "";
    const assignmentIdMatch = description.match(/配置ID:\s*(ASG-[A-Z0-9]+)/);
    if (!assignmentIdMatch) continue;

    const assignmentId = assignmentIdMatch[1];
    const assignment = getAssignmentById(assignmentId);
    if (!assignment || assignment.status === "cancelled") continue;

    // 時間変更の検出 → shift 更新
    const startTime = event.getStartTime() as unknown as Date;
    const startHour = startTime.getHours();
    let newShift = assignment.shift;

    if (startHour >= 4 && startHour < 12) {
      newShift = "morning";
    } else if (startHour >= 12 && startHour < 20) {
      newShift = "afternoon";
    } else {
      newShift = "night";
    }

    if (newShift !== assignment.shift) {
      const oldShift = assignment.shift;
      assignment.shift = newShift;
      assignment.updatedAt = nowTimestamp();
      updateAssignment(assignment);
      changedCount++;

      writeAuditLog({
        action: "CALENDAR_SHIFT_SYNC",
        actor: "calendar",
        target: assignmentId,
        detail: `シフト変更検出: ${oldShift} → ${newShift} (${assignment.workerName} ${assignment.date})`,
      });
    }

    // タイトル変更の検出（ログのみ、データ変更はしない）
    const title = event.getTitle();
    const expectedTitle = `[${assignment.lineName}] ${assignment.workerName}`;
    if (title !== expectedTitle) {
      writeAuditLog({
        action: "CALENDAR_TITLE_CHANGED",
        actor: "calendar",
        target: assignmentId,
        detail: `タイトル変更検出: "${expectedTitle}" → "${title}"`,
      });
    }
  }

  if (changedCount > 0) {
    sendDiscordText(
      `📅 **カレンダー同期**: ${changedCount}件のシフト時間帯がカレンダーから変更されました。\nスプレッドシートに反映済みです。`
    );
  }

  return changedCount;
}

/**
 * カレンダーと配置データの整合性チェック
 * 手動実行 or 定期実行で呼び出す
 */
function checkCalendarConsistency(date: string): {
  mismatches: string[];
  orphanedEvents: string[];
  missingEvents: string[];
} {
  const assignments = getAssignmentsByDate(date)
    .filter((a) => a.status === "confirmed");
  const calendarEvents = getCalendarEventsForDate(parseDate(date));

  const mismatches: string[] = [];
  const orphanedEvents: string[] = [];
  const missingEvents: string[] = [];

  // 配置データにあるがカレンダーにないもの
  for (const assignment of assignments) {
    if (!assignment.calendarEventId) {
      missingEvents.push(
        `配置 ${assignment.id} (${assignment.workerName} @ ${assignment.lineName}) にカレンダーイベントなし`
      );
    }
  }

  // カレンダーイベントのうち配置データと紐付かないもの
  const assignmentEventIds = new Set(
    assignments.map((a) => a.calendarEventId).filter(Boolean)
  );

  for (const event of calendarEvents) {
    const desc = event.getDescription() ?? "";
    if (desc.includes("配置ID:") && !assignmentEventIds.has(event.getId())) {
      orphanedEvents.push(
        `カレンダーイベント "${event.getTitle()}" に対応する配置データなし`
      );
    }
  }

  if (mismatches.length > 0 || orphanedEvents.length > 0 || missingEvents.length > 0) {
    writeAuditLog({
      action: "CALENDAR_CONSISTENCY_CHECK",
      actor: "agent",
      target: date,
      detail: `不整合検出: mismatch=${mismatches.length}, orphan=${orphanedEvents.length}, missing=${missingEvents.length}`,
    });
  }

  return { mismatches, orphanedEvents, missingEvents };
}
