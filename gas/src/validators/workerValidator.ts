/**
 * ワーカーデータバリデーター
 */

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/** ワーカーデータのバリデーション */
function validateWorkerData(data: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];

  // 必須フィールド
  if (!data.name || String(data.name).trim() === "") {
    errors.push("氏名は必須です");
  }

  if (!data.email || String(data.email).trim() === "") {
    errors.push("メールアドレスは必須です");
  } else if (!isValidEmail(String(data.email))) {
    errors.push("メールアドレスの形式が正しくありません");
  }

  // 雇用形態の選択肢チェック
  const validEmploymentTypes = ["正社員", "パート", "派遣", "契約社員"];
  if (data.employmentType && !validEmploymentTypes.includes(String(data.employmentType))) {
    errors.push(`雇用形態は ${validEmploymentTypes.join("/")} のいずれかを指定してください`);
  }

  // 出勤可能日のフォーマットチェック
  if (data.availableDays) {
    const validDays = ["月", "火", "水", "木", "金", "土", "日"];
    const days = String(data.availableDays).split(",").map((d) => d.trim());
    const invalidDays = days.filter((d) => !validDays.includes(d));
    if (invalidDays.length > 0) {
      errors.push(`出勤可能日に不正な値があります: ${invalidDays.join(", ")}`);
    }
  }

  // 週最大勤務時間
  if (data.maxHoursPerWeek !== undefined) {
    const hours = Number(data.maxHoursPerWeek);
    if (isNaN(hours) || hours < 1 || hours > 60) {
      errors.push("週最大勤務時間は1〜60の範囲で指定してください");
    }
  }

  // 電話番号の簡易チェック
  if (data.phone) {
    const phone = String(data.phone).replace(/[-\s]/g, "");
    if (!/^\d{10,11}$/.test(phone)) {
      errors.push("電話番号の形式が正しくありません（10〜11桁の数字）");
    }
  }

  return { valid: errors.length === 0, errors };
}

/** メールアドレスの簡易バリデーション */
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** メールアドレスの重複チェック */
function isEmailDuplicate(email: string, excludeWorkerId?: string): boolean {
  const workers = getAllWorkers();
  return workers.some((w) =>
    w.email.toLowerCase() === email.toLowerCase() &&
    w.id !== excludeWorkerId
  );
}
