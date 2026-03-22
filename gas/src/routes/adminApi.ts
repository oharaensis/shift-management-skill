/**
 * 管理者用 API
 * ワーカー・ラインのCRUD操作
 */

// ── ワーカー管理 ──

/** ワーカー一覧取得 */
function handleGetWorkers(params: Record<string, string>): Record<string, unknown> {
  const status = params.status; // "active" | "inactive" | "on_leave" | undefined
  let workers = getAllWorkers();
  if (status) {
    workers = workers.filter((w) => w.status === status);
  }

  return {
    success: true,
    data: workers.map((w) => ({
      ...w,
      skills: getSkillsByWorkerId(w.id).map((s) => ({
        name: s.skillName,
        level: s.level,
        certified: s.certified,
      })),
    })),
  };
}

/** ワーカー詳細取得 */
function handleGetWorkerDetail(params: Record<string, string>): Record<string, unknown> {
  const workerId = params.workerId;
  if (!workerId) return { success: false, error: "workerId が必要です" };

  const worker = getWorkerById(workerId);
  if (!worker) return { success: false, error: "ワーカーが見つかりません" };

  const skills = getSkillsByWorkerId(workerId);
  const recentAssignments = getAssignmentsByDateRange(
    toDateString(addDays(new Date(), -7)),
    toDateString(addDays(new Date(), 14))
  ).filter((a) => a.workerId === workerId);

  return {
    success: true,
    data: {
      worker,
      skills,
      recentAssignments,
      summary: formatWorkerSummary(worker),
    },
  };
}

/** ワーカー作成（直接登録、チャット経由でない場合） */
function handleCreateWorker(body: Record<string, unknown>): Record<string, unknown> {
  const validation = validateWorkerData(body);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  if (body.email && isEmailDuplicate(String(body.email))) {
    return { success: false, error: "メールアドレスが既に登録されています" };
  }

  const now = nowTimestamp();
  const workerId = generateWorkerId();

  const worker: Worker = {
    id: workerId,
    name: String(body.name ?? ""),
    email: String(body.email ?? ""),
    phone: String(body.phone ?? ""),
    employmentType: String(body.employmentType ?? "正社員"),
    availableDays: String(body.availableDays ?? ""),
    maxHoursPerWeek: Number(body.maxHoursPerWeek) || 40,
    status: "active",
    reminderEnabled: String(body.reminderEnabled ?? "true"),
    notes: String(body.notes ?? ""),
    createdAt: now,
    updatedAt: now,
  };
  createWorker(worker);

  // スキル登録
  if (Array.isArray(body.skills)) {
    for (const skill of body.skills) {
      addWorkerSkill({
        workerId,
        skillName: typeof skill === "string" ? skill : String((skill as Record<string, unknown>).name ?? ""),
        level: typeof skill === "string" ? 1 : Number((skill as Record<string, unknown>).level ?? 1),
        certified: false,
        certifiedDate: "",
      });
    }
  }

  writeAuditLog({
    action: "CREATE_WORKER_DIRECT",
    actor: "admin",
    target: workerId,
    detail: `ワーカー直接登録: ${worker.name}`,
  });

  return { success: true, workerId, workerName: worker.name };
}

/** ワーカー更新 */
function handleUpdateWorker(body: Record<string, unknown>): Record<string, unknown> {
  const workerId = String(body.workerId ?? body.id ?? "");
  if (!workerId) return { success: false, error: "workerId が必要です" };

  const existing = getWorkerById(workerId);
  if (!existing) return { success: false, error: "ワーカーが見つかりません" };

  const now = nowTimestamp();
  const updated: Worker = {
    ...existing,
    name: String(body.name ?? existing.name),
    email: String(body.email ?? existing.email),
    phone: String(body.phone ?? existing.phone),
    employmentType: String(body.employmentType ?? existing.employmentType),
    availableDays: String(body.availableDays ?? existing.availableDays),
    maxHoursPerWeek: Number(body.maxHoursPerWeek ?? existing.maxHoursPerWeek),
    status: String(body.status ?? existing.status),
    notes: String(body.notes ?? existing.notes),
    updatedAt: now,
  };

  const validation = validateWorkerData(updated as unknown as Record<string, unknown>);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  updateWorker(updated);

  writeAuditLog({
    action: "UPDATE_WORKER",
    actor: "admin",
    target: workerId,
    detail: `ワーカー更新: ${updated.name}`,
  });

  return { success: true, workerId };
}

// ── ライン管理 ──

/** ライン一覧取得 */
function handleGetLines(params: Record<string, string>): Record<string, unknown> {
  const status = params.status;
  let lines = getAllLines();
  if (status) {
    lines = lines.filter((l) => l.status === status);
  }

  return { success: true, data: lines };
}

/** ライン詳細取得 */
function handleGetLineDetail(params: Record<string, string>): Record<string, unknown> {
  const lineId = params.lineId;
  if (!lineId) return { success: false, error: "lineId が必要です" };

  const line = getLineById(lineId);
  if (!line) return { success: false, error: "ラインが見つかりません" };

  const todayAssignments = getAssignmentsByDate(toDateString())
    .filter((a) => a.lineId === lineId && a.status !== "cancelled");

  return {
    success: true,
    data: {
      line,
      todayAssignments,
      summary: formatLineSummary(line),
    },
  };
}

/** ライン作成 */
function handleCreateLine(body: Record<string, unknown>): Record<string, unknown> {
  const validation = validateLineData(body);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  if (body.name && isLineNameDuplicate(String(body.name))) {
    return { success: false, error: "ライン名が既に登録されています" };
  }

  const now = nowTimestamp();
  const lineId = generateLineId();

  const reqWorkers = Number(body.requiredWorkers) || 1;
  const line: Line = {
    id: lineId,
    name: String(body.name ?? ""),
    area: String(body.area ?? ""),
    requiredWorkers: reqWorkers,
    minWorkers: Number(body.minWorkers) || reqWorkers,
    maxWorkers: Number(body.maxWorkers) || reqWorkers,
    capacityTable: String(body.capacityTable ?? ""),
    requiredSkills: Array.isArray(body.requiredSkills)
      ? (body.requiredSkills as string[]).join(",")
      : String(body.requiredSkills ?? ""),
    priority: Number(body.priority) || 3,
    operatingHours: String(body.operatingHours ?? "08:00-17:00"),
    status: "active",
    flexibleStaffing: String(body.flexibleStaffing ?? "true"),
    notes: String(body.notes ?? ""),
    metadata: String(body.metadata ?? ""),
    createdAt: now,
    updatedAt: now,
  };
  createLine(line);

  writeAuditLog({
    action: "CREATE_LINE_DIRECT",
    actor: "admin",
    target: lineId,
    detail: `ライン直接登録: ${line.name}`,
  });

  return { success: true, lineId, lineName: line.name };
}

/** ライン更新 */
function handleUpdateLine(body: Record<string, unknown>): Record<string, unknown> {
  const lineId = String(body.lineId ?? body.id ?? "");
  if (!lineId) return { success: false, error: "lineId が必要です" };

  const existing = getLineById(lineId);
  if (!existing) return { success: false, error: "ラインが見つかりません" };

  const now = nowTimestamp();
  const updated: Line = {
    ...existing,
    name: String(body.name ?? existing.name),
    area: String(body.area ?? existing.area),
    requiredWorkers: Number(body.requiredWorkers ?? existing.requiredWorkers),
    requiredSkills: body.requiredSkills
      ? (Array.isArray(body.requiredSkills)
        ? (body.requiredSkills as string[]).join(",")
        : String(body.requiredSkills))
      : existing.requiredSkills,
    priority: Number(body.priority ?? existing.priority),
    operatingHours: String(body.operatingHours ?? existing.operatingHours),
    status: String(body.status ?? existing.status),
    notes: String(body.notes ?? existing.notes),
    updatedAt: now,
  };

  const validation = validateLineData(updated as unknown as Record<string, unknown>);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  updateLine(updated);

  writeAuditLog({
    action: "UPDATE_LINE",
    actor: "admin",
    target: lineId,
    detail: `ライン更新: ${updated.name}`,
  });

  return { success: true, lineId };
}

/** 監査ログ取得 */
function handleGetAuditLogs(params: Record<string, string>): Record<string, unknown> {
  const limit = Number(params.limit) || 50;
  const action = params.action;
  const target = params.target;

  let logs;
  if (action) {
    logs = getAuditLogsByAction(action, limit);
  } else if (target) {
    logs = getAuditLogsByTarget(target, limit);
  } else {
    logs = getRecentAuditLogs(limit);
  }

  return { success: true, data: logs };
}
