/**
 * ラインデータバリデーター
 */

/** ラインデータのバリデーション */
function validateLineData(data: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];

  if (!data.name || String(data.name).trim() === "") {
    errors.push("ライン名称は必須です");
  }

  if (!data.area || String(data.area).trim() === "") {
    errors.push("エリアは必須です");
  }

  if (data.requiredWorkers !== undefined) {
    const num = Number(data.requiredWorkers);
    if (isNaN(num) || num < 1 || num > 50) {
      errors.push("必要人数は1〜50の範囲で指定してください");
    }
  } else {
    errors.push("必要人数は必須です");
  }

  if (data.priority !== undefined) {
    const p = Number(data.priority);
    if (isNaN(p) || p < 1 || p > 5) {
      errors.push("優先度は1〜5の範囲で指定してください (1=最高)");
    }
  }

  // 稼働時間のフォーマットチェック (HH:MM-HH:MM)
  if (data.operatingHours) {
    const pattern = /^\d{2}:\d{2}-\d{2}:\d{2}$/;
    if (!pattern.test(String(data.operatingHours))) {
      errors.push("稼働時間は HH:MM-HH:MM の形式で指定してください");
    }
  }

  return { valid: errors.length === 0, errors };
}

/** ライン名の重複チェック */
function isLineNameDuplicate(name: string, excludeLineId?: string): boolean {
  const lines = getAllLines();
  return lines.some((l) => l.name === name && l.id !== excludeLineId);
}
