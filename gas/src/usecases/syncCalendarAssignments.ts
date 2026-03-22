/**
 * ユースケース: カレンダー同期
 * 確定済み配置データをGoogleカレンダーに反映する
 */

/** 指定日の配置をカレンダーに同期 */
function executeSyncCalendarAssignments(date: string): {
  synced: number;
  skipped: number;
  errors: number;
} {
  let synced = 0;
  let skipped = 0;
  let errors = 0;

  const assignments = getAssignmentsByDate(date)
    .filter((a) => a.status === "confirmed");

  for (const assignment of assignments) {
    // 既にカレンダーイベントがある場合はスキップ
    if (assignment.calendarEventId) {
      skipped++;
      continue;
    }

    try {
      const eventId = createAssignmentEvent(assignment);
      assignment.calendarEventId = eventId;
      assignment.updatedAt = nowTimestamp();
      updateAssignment(assignment);
      synced++;
    } catch (e) {
      Logger.log(`カレンダー同期エラー [${assignment.id}]: ${(e as Error).message}`);
      errors++;
    }
  }

  writeAuditLog({
    action: "SYNC_CALENDAR",
    actor: "agent",
    target: date,
    detail: `カレンダー同期: 同期=${synced}, スキップ=${skipped}, エラー=${errors}`,
  });

  return { synced, skipped, errors };
}

/** キャンセルされた配置のカレンダーイベントを削除 */
function executeSyncCancelledAssignments(date: string): number {
  let deleted = 0;

  const cancelled = getAssignmentsByDate(date)
    .filter((a) => a.status === "cancelled" && a.calendarEventId);

  for (const assignment of cancelled) {
    try {
      deleteCalendarEvent(assignment.calendarEventId);
      assignment.calendarEventId = "";
      assignment.updatedAt = nowTimestamp();
      updateAssignment(assignment);
      deleted++;
    } catch (e) {
      Logger.log(`カレンダー削除エラー [${assignment.id}]: ${(e as Error).message}`);
    }
  }

  return deleted;
}

/** 日付範囲のカレンダー一括同期 */
function executeBulkCalendarSync(fromDate: string, toDate: string): void {
  const current = parseDate(fromDate);
  const end = parseDate(toDate);

  while (current <= end) {
    const dateStr = toDateString(current);
    executeSyncCalendarAssignments(dateStr);
    executeSyncCancelledAssignments(dateStr);
    current.setDate(current.getDate() + 1);
  }
}
