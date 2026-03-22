/**
 * ガントビューアー用 API
 * フロントエンド（ガントチャート表示）からのリクエストを処理
 */

/** ガントチャートデータ取得 */
function handleGetGanttData(params: Record<string, string>): Record<string, unknown> {
  const fromDate = params.from ?? toDateString();
  const toDate = params.to ?? toDateString(addDays(new Date(), 6)); // デフォルト1週間

  const ganttData = getGanttData(fromDate, toDate);
  const workers = getActiveWorkers();

  return {
    success: true,
    data: {
      fromDate,
      toDate,
      days: ganttData,
      workers: workers.map((w) => ({
        id: w.id,
        name: w.name,
        employmentType: w.employmentType,
        skills: getSkillsByWorkerId(w.id).map((s) => s.skillName),
      })),
    },
  };
}

/** 日別配置データ取得 */
function handleGetDailyAssignments(params: Record<string, string>): Record<string, unknown> {
  const date = params.date ?? toDateString();
  const assignments = getAssignmentsByDate(date);
  const coverage = validateLineCoverage(date);
  const absences = getAbsenceLogsByDate(date);

  return {
    success: true,
    data: {
      date,
      weekday: getJapaneseWeekday(parseDate(date)),
      assignments: assignments.map((a) => ({
        id: a.id,
        lineId: a.lineId,
        lineName: a.lineName,
        workerId: a.workerId,
        workerName: a.workerName,
        shift: a.shift,
        status: a.status,
      })),
      coverage: coverage.map((c) => ({
        lineId: c.lineId,
        lineName: c.lineName,
        required: c.required,
        assigned: c.assigned,
        shortage: c.shortage,
        isCovered: c.isCovered,
      })),
      absences: absences.map((a) => ({
        id: a.id,
        workerName: a.workerName,
        type: a.type,
        reason: a.reason,
        status: a.status,
      })),
    },
  };
}

/** ワーカー別スケジュール取得 */
function handleGetWorkerSchedule(params: Record<string, string>): Record<string, unknown> {
  const workerId = params.workerId;
  if (!workerId) return { success: false, error: "workerId が必要です" };

  const fromDate = params.from ?? toDateString();
  const toDate = params.to ?? toDateString(addDays(new Date(), 30));

  const worker = getWorkerById(workerId);
  if (!worker) return { success: false, error: `ワーカーが見つかりません: ${workerId}` };

  const assignments = getAssignmentsByDateRange(fromDate, toDate)
    .filter((a) => a.workerId === workerId && a.status !== "cancelled");

  return {
    success: true,
    data: {
      worker: {
        id: worker.id,
        name: worker.name,
        employmentType: worker.employmentType,
      },
      assignments: assignments.map((a) => ({
        date: a.date,
        lineId: a.lineId,
        lineName: a.lineName,
        shift: a.shift,
        status: a.status,
      })),
    },
  };
}
