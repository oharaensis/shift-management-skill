/**
 * Google Calendar サービス
 * シフト配置、欠勤、管理イベントのCRUD
 */

interface CalendarEventParams {
  title: string;
  description: string;
  startTime: Date;
  endTime: Date;
  calendarId?: string;
  color?: GoogleAppsScript.Calendar.EventColor;
  guests?: string[];
}

/** シフトカレンダーを取得 */
function getShiftCalendar(): GoogleAppsScript.Calendar.Calendar {
  const calId = getShiftCalendarId();
  if (!calId) throw new Error("SHIFT_CALENDAR_ID が未設定です");
  return CalendarApp.getCalendarById(calId);
}

/** 管理者カレンダーを取得 */
function getManagerCalendar(): GoogleAppsScript.Calendar.Calendar {
  const calId = getManagerCalendarId();
  if (!calId) {
    // 管理者カレンダー未設定時はデフォルトカレンダーを使用
    return CalendarApp.getDefaultCalendar();
  }
  return CalendarApp.getCalendarById(calId);
}

/** カレンダーイベントを作成 */
function createCalendarEvent(params: CalendarEventParams): GoogleAppsScript.Calendar.CalendarEvent {
  const cal = params.calendarId
    ? CalendarApp.getCalendarById(params.calendarId)
    : getShiftCalendar();

  const event = cal.createEvent(params.title, params.startTime, params.endTime, {
    description: params.description,
    guests: params.guests?.join(","),
  });

  if (params.color) {
    event.setColor(params.color.toString());
  }

  return event;
}

/** 配置をカレンダーイベントとして登録 */
function createAssignmentEvent(assignment: DailyAssignment): string {
  const date = parseDate(assignment.date);

  // シフト種別に応じた時間帯を設定
  let startHour: number, endHour: number;
  switch (assignment.shift) {
    case "morning":
      startHour = 6;
      endHour = 14;
      break;
    case "afternoon":
      startHour = 14;
      endHour = 22;
      break;
    case "night":
      startHour = 22;
      endHour = 6; // 翌日
      break;
    default:
      startHour = 8;
      endHour = 17;
  }

  const startTime = new Date(date);
  startTime.setHours(startHour, 0, 0, 0);

  const endTime = new Date(date);
  if (endHour > startHour) {
    endTime.setHours(endHour, 0, 0, 0);
  } else {
    // 翌日にまたがる場合
    endTime.setDate(endTime.getDate() + 1);
    endTime.setHours(endHour, 0, 0, 0);
  }

  const worker = getWorkerById(assignment.workerId);
  const description = [
    `ライン: ${assignment.lineName}`,
    `作業者: ${assignment.workerName}`,
    `シフト: ${assignment.shift}`,
    `配置ID: ${assignment.id}`,
    `提案ID: ${assignment.proposalId}`,
  ].join("\n");

  const event = createCalendarEvent({
    title: `[${assignment.lineName}] ${assignment.workerName}`,
    description,
    startTime,
    endTime,
    guests: worker?.email ? [worker.email] : [],
    color: getShiftColor(assignment.shift),
  });

  return event.getId();
}

/** シフト種別ごとのカレンダーカラー */
function getShiftColor(shift: string): GoogleAppsScript.Calendar.EventColor {
  switch (shift) {
    case "morning":
      return CalendarApp.EventColor.CYAN;
    case "afternoon":
      return CalendarApp.EventColor.YELLOW;
    case "night":
      return CalendarApp.EventColor.MAUVE;
    default:
      return CalendarApp.EventColor.PALE_BLUE;
  }
}

/** 欠勤イベントをカレンダーに登録 */
function createAbsenceEvent(absence: AbsenceLog): string {
  const date = parseDate(absence.date);
  const startTime = new Date(date);
  startTime.setHours(0, 0, 0, 0);
  const endTime = new Date(date);
  endTime.setHours(23, 59, 59, 0);

  const event = createCalendarEvent({
    title: `【欠勤】${absence.workerName} - ${absence.type}`,
    description: [
      `理由: ${absence.reason}`,
      `届出元: ${absence.source}`,
      `ID: ${absence.id}`,
    ].join("\n"),
    startTime,
    endTime,
    color: CalendarApp.EventColor.RED,
  });

  return event.getId();
}

/** カレンダーイベントを削除 */
function deleteCalendarEvent(eventId: string, calendarId?: string): void {
  const cal = calendarId
    ? CalendarApp.getCalendarById(calendarId)
    : getShiftCalendar();

  try {
    const event = cal.getEventById(eventId);
    if (event) {
      event.deleteEvent();
    }
  } catch (e) {
    Logger.log(`カレンダーイベント削除エラー (${eventId}): ${(e as Error).message}`);
  }
}

/** 指定日のカレンダーイベントを取得 */
function getCalendarEventsForDate(date: Date, calendarId?: string): GoogleAppsScript.Calendar.CalendarEvent[] {
  const cal = calendarId
    ? CalendarApp.getCalendarById(calendarId)
    : getShiftCalendar();

  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  return cal.getEvents(startOfDay, endOfDay);
}

/** カレンダーイベントを更新 */
function updateCalendarEventTitle(eventId: string, newTitle: string, calendarId?: string): void {
  const cal = calendarId
    ? CalendarApp.getCalendarById(calendarId)
    : getShiftCalendar();

  try {
    const event = cal.getEventById(eventId);
    if (event) {
      event.setTitle(newTitle);
    }
  } catch (e) {
    Logger.log(`カレンダーイベント更新エラー (${eventId}): ${(e as Error).message}`);
  }
}

/**
 * カレンダーの変更を検出（CalendarTrigger用）
 * 最後のチェック以降に変更されたイベントを返す
 */
function getRecentCalendarChanges(
  sinceMinutes: number = 10
): GoogleAppsScript.Calendar.CalendarEvent[] {
  const cal = getShiftCalendar();
  const now = new Date();
  const since = new Date(now.getTime() - sinceMinutes * 60 * 1000);

  // 今後30日間のイベントを取得し、最終更新日時でフィルタ
  const futureEnd = addDays(now, 30);
  const events = cal.getEvents(now, futureEnd);

  return events.filter((event) => {
    return (event.getLastUpdated() as unknown as Date).getTime() >= since.getTime();
  });
}
