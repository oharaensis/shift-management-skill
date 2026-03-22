/**
 * ワーカー情報フォーマッター
 * 表示・通知用にワーカー情報を整形
 */

/** ワーカー情報をテキストサマリーにフォーマット */
function formatWorkerSummary(worker: Worker): string {
  const skills = getSkillsByWorkerId(worker.id);
  const skillList = skills.map((s) =>
    `  - ${s.skillName} (Lv.${s.level}${s.certified ? " ★認定済" : ""})`
  ).join("\n");

  return [
    `【ワーカー情報】`,
    `ID: ${worker.id}`,
    `氏名: ${worker.name}`,
    `メール: ${worker.email}`,
    `電話: ${worker.phone}`,
    `雇用形態: ${worker.employmentType}`,
    `出勤可能日: ${worker.availableDays}`,
    `週最大勤務時間: ${worker.maxHoursPerWeek}h`,
    `ステータス: ${worker.status}`,
    `スキル:`,
    skillList || "  (未登録)",
    worker.notes ? `備考: ${worker.notes}` : "",
  ].filter(Boolean).join("\n");
}

/** ワーカー情報を確認用コンパクト表示 */
function formatWorkerCompact(worker: Worker): string {
  const statusEmoji = worker.status === "active" ? "✅" :
    worker.status === "on_leave" ? "🔄" : "⛔";
  return `${statusEmoji} ${worker.name} (${worker.employmentType}) [${worker.id}]`;
}

/** ワーカードラフトを確認画面用にフォーマット */
function formatWorkerDraftForConfirmation(draft: WorkerDraft): string {
  const data = JSON.parse(draft.data);
  return [
    `=== ワーカー登録確認 ===`,
    `ドラフトID: ${draft.id}`,
    ``,
    `氏名: ${data.name ?? "未設定"}`,
    `メール: ${data.email ?? "未設定"}`,
    `電話: ${data.phone ?? "未設定"}`,
    `雇用形態: ${data.employmentType ?? "未設定"}`,
    `出勤可能日: ${data.availableDays ?? "未設定"}`,
    `週最大勤務時間: ${data.maxHoursPerWeek ?? "未設定"}h`,
    `スキル: ${(data.skills ?? []).join(", ") || "未設定"}`,
    `備考: ${data.notes ?? "なし"}`,
    ``,
    `作成日時: ${draft.createdAt}`,
  ].join("\n");
}

/** ワーカー一覧をテーブル形式でフォーマット */
function formatWorkerList(workers: Worker[]): string {
  if (workers.length === 0) return "(ワーカーが登録されていません)";

  const header = "| ID | 氏名 | 雇用形態 | 状態 |";
  const separator = "|---|---|---|---|";
  const rows = workers.map((w) =>
    `| ${w.id} | ${w.name} | ${w.employmentType} | ${w.status} |`
  );

  return [header, separator, ...rows].join("\n");
}
