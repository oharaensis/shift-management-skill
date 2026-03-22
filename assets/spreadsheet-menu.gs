/**
 * シフト管理設定メニュー（スプレッドシートバインドスクリプト）
 *
 * セットアップ:
 *   1. マスタ用スプレッドシートを開く
 *   2. 拡張機能 → Apps Script
 *   3. このコードを貼り付けて保存
 *   4. 下の GAS_URL と API_KEY を自分の環境に書き換える
 *   5. スプレッドシートをリロード
 *   6. メニューバーに「⚙️ シフト管理設定」が表示される
 *   7. 初回実行時に権限の承認ダイアログが出るので許可する
 */

// ═══════════════════════════════════════
// ★ ここを自分の環境に書き換えてください ★
var GAS_URL = "https://script.google.com/macros/s/＜デプロイID＞/exec";
var API_KEY = "＜APIキー＞";
// ═══════════════════════════════════════

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  ui.createMenu("⚙️ シフト管理設定")
    .addItem("📋 現在の設定を確認", "showCurrentSettings")
    .addSeparator()
    .addSubMenu(ui.createMenu("📧 打診メール自動送信")
      .addItem("✅ ON にする", "autoSendInquiryOn")
      .addItem("❌ OFF にする（下書きのみ）", "autoSendInquiryOff"))
    .addSubMenu(ui.createMenu("📅 自動シフト生成（30日先）")
      .addItem("✅ ON にする", "autoShiftPlannerOn")
      .addItem("❌ OFF にする", "autoShiftPlannerOff"))
    .addSubMenu(ui.createMenu("🔔 リマインドメール（22時）")
      .addItem("✅ ON にする", "reminderMailOn")
      .addItem("❌ OFF にする", "reminderMailOff"))
    .addSubMenu(ui.createMenu("🐛 デバッグモード")
      .addItem("✅ ON にする", "debugModeOn")
      .addItem("❌ OFF にする", "debugModeOff"))
    .addToUi();
}

// ── API呼び出しヘルパー ──

/** メインGASのAPIを呼ぶ（POST 2段階パターン） */
function callApi_(action, data) {
  var payload = { action: action, apiKey: API_KEY };
  if (data) {
    for (var key in data) {
      payload[key] = data[key];
    }
  }

  var options = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    followRedirects: false,
    muteHttpExceptions: true
  };

  // Stage 1: リダイレクトURLを取得
  var response = UrlFetchApp.fetch(GAS_URL, options);
  var redirectUrl = "";

  if (response.getResponseCode() === 302) {
    var headers = response.getAllHeaders();
    redirectUrl = headers["Location"] || headers["location"] || "";
  }

  if (!redirectUrl) {
    // リダイレクトなしの場合はそのまま返す
    return JSON.parse(response.getContentText());
  }

  // Stage 2: リダイレクトURLからレスポンス取得
  var result = UrlFetchApp.fetch(redirectUrl, { muteHttpExceptions: true });
  return JSON.parse(result.getContentText());
}

/** 設定を取得 */
function getSettings_() {
  return callApi_("getSettings", {});
}

/** 設定を更新 */
function updateSetting_(key, value) {
  var data = {};
  data[key] = value;
  return callApi_("updateSettings", data);
}

// ── 設定確認 ──

function showCurrentSettings() {
  var res = getSettings_();
  if (!res.success) {
    SpreadsheetApp.getUi().alert("エラー", "設定の取得に失敗しました: " + (res.error || ""), SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }
  var s = res.settings;
  var lines = [
    "📧 打診メール自動送信: " + (s.AUTO_SEND_INQUIRY === "true" ? "ON（即送信）" : "OFF（下書きのみ）"),
    "📅 自動シフト生成: " + (s.AUTO_SHIFT_PLANNER_ENABLED === "true" ? "ON" : "OFF"),
    "🔔 リマインドメール: " + (s.REMINDER_MAIL_ENABLED === "true" ? "ON" : "OFF"),
    "🐛 デバッグモード: " + (s.DEBUG_MODE === "true" ? "ON" : "OFF"),
    "",
    "── 接続情報 ──",
    "管理者メール: " + (s.MANAGER_EMAIL || "未設定"),
    "Discord通知: " + s.DISCORD_WEBHOOK_URL,
    "Discord緊急: " + s.DISCORD_URGENT_WEBHOOK_URL,
    "欠勤ラベル: " + s.ABSENCE_MAIL_LABEL,
    "返信ラベル: " + s.RESPONSE_MAIL_LABEL,
    "希望ラベル: " + s.WORKER_REQUEST_MAIL_LABEL,
  ];
  SpreadsheetApp.getUi().alert("現在の設定", lines.join("\n"), SpreadsheetApp.getUi().ButtonSet.OK);
}

// ── トグル関数 ──

function autoSendInquiryOn() {
  updateSetting_("AUTO_SEND_INQUIRY", "true");
  SpreadsheetApp.getUi().alert("📧 打診メール自動送信を ON にしました。\n出勤打診メールが即座に送信されます。");
}
function autoSendInquiryOff() {
  updateSetting_("AUTO_SEND_INQUIRY", "false");
  SpreadsheetApp.getUi().alert("📧 打診メール自動送信を OFF にしました。\n出勤打診メールは下書きのみ作成されます。");
}
function autoShiftPlannerOn() {
  updateSetting_("AUTO_SHIFT_PLANNER_ENABLED", "true");
  SpreadsheetApp.getUi().alert("📅 自動シフト生成を ON にしました。\nエージェントが毎日30日先のシフトを自動生成します。");
}
function autoShiftPlannerOff() {
  updateSetting_("AUTO_SHIFT_PLANNER_ENABLED", "false");
  SpreadsheetApp.getUi().alert("📅 自動シフト生成を OFF にしました。\n手動でシフトを組む運用になります。");
}
function reminderMailOn() {
  updateSetting_("REMINDER_MAIL_ENABLED", "true");
  SpreadsheetApp.getUi().alert("🔔 リマインドメールを ON にしました。\n毎日22時に翌日シフトのリマインドが送信されます。");
}
function reminderMailOff() {
  updateSetting_("REMINDER_MAIL_ENABLED", "false");
  SpreadsheetApp.getUi().alert("🔔 リマインドメールを OFF にしました。");
}
function debugModeOn() {
  updateSetting_("DEBUG_MODE", "true");
  SpreadsheetApp.getUi().alert("🐛 デバッグモードを ON にしました。\n詳細ログが出力されます。");
}
function debugModeOff() {
  updateSetting_("DEBUG_MODE", "false");
  SpreadsheetApp.getUi().alert("🐛 デバッグモードを OFF にしました。");
}
