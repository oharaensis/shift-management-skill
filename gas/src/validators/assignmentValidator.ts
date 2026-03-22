/**
 * 配置データバリデーター
 * スキル・出勤可能日・勤務時間制約を検証
 */

interface AssignmentValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * 配置の妥当性を検証
 * - ワーカーが該当日に出勤可能か
 * - ワーカーが必要スキルを持っているか
 * - 週の勤務時間上限を超えていないか
 * - 同一ワーカーの二重配置がないか
 */
function validateAssignment(
  workerId: string,
  lineId: string,
  date: string,
  shift: string
): AssignmentValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const worker = getWorkerById(workerId);
  if (!worker) {
    errors.push(`ワーカーが見つかりません: ${workerId}`);
    return { valid: false, errors, warnings };
  }

  if (worker.status !== "active") {
    errors.push(`ワーカーのステータスが active ではありません: ${worker.status}`);
  }

  const line = getLineById(lineId);
  if (!line) {
    errors.push(`ラインが見つかりません: ${lineId}`);
    return { valid: false, errors, warnings };
  }

  if (line.status !== "active") {
    errors.push(`ラインのステータスが active ではありません: ${line.status}`);
  }

  // ── 出勤可能日チェック ──
  const targetDate = parseDate(date);
  const dayOfWeek = getJapaneseWeekday(targetDate);
  const availableDays = worker.availableDays.split(",").map((d) => d.trim());

  if (availableDays.length > 0 && availableDays[0] !== "" && !availableDays.includes(dayOfWeek)) {
    errors.push(
      `${worker.name} は ${dayOfWeek}曜日 が出勤可能日に含まれていません (可能日: ${worker.availableDays})`
    );
  }

  // ── スキルチェック ──
  if (line.requiredSkills) {
    const requiredSkills = line.requiredSkills.split(",").map((s) => s.trim());
    const workerSkills = getSkillsByWorkerId(workerId);
    const workerSkillNames = workerSkills.map((s) => s.skillName);

    const missingSkills = requiredSkills.filter((s) => !workerSkillNames.includes(s));
    if (missingSkills.length > 0) {
      // スキル不足は警告（緊急時は代替者として許容する場合がある）
      warnings.push(
        `${worker.name} は以下のスキルが不足しています: ${missingSkills.join(", ")}`
      );
    }

    // スキルレベルが低い場合の警告
    for (const skill of workerSkills) {
      if (requiredSkills.includes(skill.skillName) && Number(skill.level) < 2) {
        warnings.push(
          `${worker.name} の ${skill.skillName} スキルレベルが低いです (Lv.${skill.level})`
        );
      }
    }
  }

  // ── 二重配置チェック ──
  const existingAssignments = getAssignmentsByWorker(workerId, date);
  const activeAssignments = existingAssignments.filter((a) => a.status !== "cancelled");

  if (activeAssignments.length > 0) {
    // 同一シフトへの二重配置はエラー
    const sameShift = activeAssignments.find((a) => a.shift === shift);
    if (sameShift) {
      errors.push(
        `${worker.name} は同日同シフト(${shift})に既に配置済みです: ${sameShift.lineName}`
      );
    }
    // 異なるシフトでも連続する場合は警告
    if (activeAssignments.length >= 1 && !sameShift) {
      warnings.push(
        `${worker.name} は同日に複数シフトが割り当てられます (既存: ${activeAssignments.map((a) => a.shift).join(", ")})`
      );
    }
  }

  // ── 週間勤務時間チェック ──
  const weekStart = getWeekStart(targetDate);
  const weekEnd = addDays(weekStart, 6);
  const weekAssignments = getAssignmentsByDateRange(
    toDateString(weekStart),
    toDateString(weekEnd)
  ).filter((a) => a.workerId === workerId && a.status !== "cancelled");

  // 1シフトあたり8時間と仮定
  const currentWeekHours = weekAssignments.length * 8;
  const newWeekHours = currentWeekHours + 8;
  const maxHours = Number(worker.maxHoursPerWeek) || 40;

  if (newWeekHours > maxHours) {
    warnings.push(
      `${worker.name} の週間勤務時間が上限を超えます (${newWeekHours}h / ${maxHours}h)`
    );
  }

  // ── 欠勤チェック ──
  const absences = getAbsenceLogsByDate(date);
  const isAbsent = absences.some(
    (a) => a.workerId === workerId && a.status !== "resolved"
  );
  if (isAbsent) {
    errors.push(`${worker.name} は ${date} に欠勤届が出ています`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

/** 指定日を含む週の月曜日を取得 */
function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const dayOfWeek = d.getDay();
  // 月曜日を週の開始とする (日曜=0 → 6日戻す)
  const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  d.setDate(d.getDate() - diff);
  return d;
}

/**
 * ライン全体の配置充足状況を検証
 * 各ラインが必要人数を満たしているか確認
 */
function validateLineCoverage(date: string): {
  lineId: string;
  lineName: string;
  required: number;
  assigned: number;
  shortage: number;
  isCovered: boolean;
}[] {
  const lines = getActiveLines();
  const assignments = getAssignmentsByDate(date)
    .filter((a) => a.status !== "cancelled");

  return lines.map((line) => {
    const lineAssignments = assignments.filter((a) => a.lineId === line.id);
    const required = Number(line.requiredWorkers);
    const assigned = lineAssignments.length;

    return {
      lineId: line.id,
      lineName: line.name,
      required,
      assigned,
      shortage: Math.max(0, required - assigned),
      isCovered: assigned >= required,
    };
  });
}
