/**
 * ライン情報フォーマッター
 * 表示・通知用にライン情報を整形
 */

/** ライン情報をテキストサマリーにフォーマット */
function formatLineSummary(line: Line): string {
  return [
    `【ライン情報】`,
    `ID: ${line.id}`,
    `名称: ${line.name}`,
    `エリア: ${line.area}`,
    `必要人数: ${line.requiredWorkers}名`,
    `必要スキル: ${line.requiredSkills || "なし"}`,
    `優先度: ${line.priority} (1=最高)`,
    `稼働時間: ${line.operatingHours}`,
    `ステータス: ${line.status}`,
    line.notes ? `備考: ${line.notes}` : "",
  ].filter(Boolean).join("\n");
}

/** ライン情報をコンパクト表示 */
function formatLineCompact(line: Line): string {
  const statusEmoji = line.status === "active" ? "🟢" :
    line.status === "maintenance" ? "🟡" : "🔴";
  return `${statusEmoji} ${line.name} (${line.area}) 必要${line.requiredWorkers}名 [${line.id}]`;
}

/** ラインドラフトを確認画面用にフォーマット */
function formatLineDraftForConfirmation(draft: LineDraft): string {
  const data = JSON.parse(draft.data);
  return [
    `=== ライン登録確認 ===`,
    `ドラフトID: ${draft.id}`,
    ``,
    `名称: ${data.name ?? "未設定"}`,
    `エリア: ${data.area ?? "未設定"}`,
    `必要人数: ${data.requiredWorkers ?? "未設定"}名`,
    `必要スキル: ${(data.requiredSkills ?? []).join(", ") || "未設定"}`,
    `優先度: ${data.priority ?? "未設定"}`,
    `稼働時間: ${data.operatingHours ?? "未設定"}`,
    `備考: ${data.notes ?? "なし"}`,
    ``,
    `作成日時: ${draft.createdAt}`,
  ].join("\n");
}

/** ライン一覧をテーブル形式でフォーマット */
function formatLineList(lines: Line[]): string {
  if (lines.length === 0) return "(ラインが登録されていません)";

  const header = "| ID | 名称 | エリア | 必要人数 | 優先度 | 状態 |";
  const separator = "|---|---|---|---|---|---|";
  const rows = lines.map((l) =>
    `| ${l.id} | ${l.name} | ${l.area} | ${l.requiredWorkers} | ${l.priority} | ${l.status} |`
  );

  return [header, separator, ...rows].join("\n");
}

/** カバレッジ状況をフォーマット */
function formatCoverageStatus(coverageData: {
  lineName: string;
  required: number;
  assigned: number;
  shortage: number;
  workers: string[];
}[]): string {
  return coverageData.map((c) => {
    const statusIcon = c.shortage === 0 ? "✅" : c.shortage >= 2 ? "🔴" : "🟡";
    const workerList = c.workers.length > 0 ? c.workers.join(", ") : "(未配置)";
    return `${statusIcon} ${c.lineName}: ${c.assigned}/${c.required}名 ${c.shortage > 0 ? `(不足${c.shortage}名)` : ""}\n   配置者: ${workerList}`;
  }).join("\n");
}
