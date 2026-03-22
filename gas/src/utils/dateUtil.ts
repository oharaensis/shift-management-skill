/**
 * 日付操作ユーティリティ
 * GAS環境ではDateオブジェクトがJST(Asia/Tokyo)で動作する前提
 */

/** 今日の日付を "YYYY-MM-DD" 形式で返す */
function toDateString(date?: Date): string {
  const d = date ?? new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** "YYYY-MM-DD" 文字列を Date に変換 */
function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** 指定日の曜日を日本語で返す */
function getJapaneseWeekday(date: Date): string {
  const days = ["日", "月", "火", "水", "木", "金", "土"];
  return days[date.getDay()];
}

/** 日付を "M月D日(曜)" 形式にフォーマット */
function formatDateJapanese(date: Date): string {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const w = getJapaneseWeekday(date);
  return `${m}月${d}日(${w})`;
}

/** n日後の日付を返す */
function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** 2つの日付間の日数差を返す */
function daysBetween(from: Date, to: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / msPerDay);
}

/** "HH:MM" 形式の時刻文字列を返す */
function toTimeString(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/** 指定日が営業日(月〜金)かどうか */
function isWeekday(date: Date): boolean {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

/** 指定日から次の営業日を取得 */
function nextBusinessDay(date: Date): Date {
  let d = addDays(date, 1);
  while (!isWeekday(d)) {
    d = addDays(d, 1);
  }
  return d;
}

/** 指定月の日付一覧を返す */
function getDaysInMonth(year: number, month: number): Date[] {
  const days: Date[] = [];
  const lastDay = new Date(year, month, 0).getDate();
  for (let d = 1; d <= lastDay; d++) {
    days.push(new Date(year, month - 1, d));
  }
  return days;
}

/** ISO8601形式のタイムスタンプ (JST) */
function nowTimestamp(): string {
  return Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
}
