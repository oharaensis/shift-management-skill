/**
 * Gmail トリガー（簡素化版）
 *
 * アーキテクチャ変更:
 * - メール内容の分析・処理はVPS上のOpenClawが担当
 * - GASのGmailトリガーは新着メールにラベルを付けるだけ
 * - VPSエージェントが getNewEmails API でポーリングして処理する
 *
 * トリガー間隔: 5分ごと (installTriggersで設定)
 */

/**
 * 新着欠勤メールにラベルを付けるトリガー
 * 時間ベーストリガーから呼び出される（5分ごと）
 *
 * メールの内容分析・ワーカー特定・提案生成などはVPS側が行う。
 * GAS側はラベリングのみ。
 */
function labelNewAbsenceEmails(): void {
  writeAuditLog({
    action: "GMAIL_LABEL_START",
    actor: "trigger",
    target: "gmail",
    detail: "Gmail ラベリングトリガー実行開始",
  });

  try {
    const labelName = getAbsenceMailLabel();

    // ラベルを取得または作成
    let label = GmailApp.getUserLabelByName(labelName);
    if (!label) {
      label = GmailApp.createLabel(labelName);
    }

    // 欠勤関連キーワードで新着メールを検索
    const query = `is:unread newer_than:1h -label:${labelName} (subject:欠勤 OR subject:休みます OR subject:遅刻 OR subject:遅れます OR subject:早退)`;
    const threads = GmailApp.search(query, 0, 20);

    let labeled = 0;
    for (const thread of threads) {
      thread.addLabel(label);
      labeled++;
    }

    if (labeled > 0) {
      Logger.log(`${labeled} 件のメールスレッドにラベル "${labelName}" を付与しました`);

      writeAuditLog({
        action: "GMAIL_LABEL_COMPLETE",
        actor: "trigger",
        target: "gmail",
        detail: `${labeled} 件のメールにラベル付与。VPSエージェントが getNewEmails でポーリング予定。`,
      });
    } else {
      if (isDebugMode()) {
        Logger.log("新着の欠勤関連メールはありません");
      }
    }

  } catch (error) {
    Logger.log(`Gmail ラベリングエラー: ${(error as Error).message}`);
    writeAuditLog({
      action: "GMAIL_LABEL_ERROR",
      actor: "trigger",
      target: "gmail",
      detail: `Gmail ラベリングエラー: ${(error as Error).message}`,
    });
  }
}

/**
 * 旧エントリポイント（後方互換性のためスタブとして残す）
 * 既存トリガーが残っている場合にエラーにならないようにする
 */
function checkGmailForAbsence(): void {
  Logger.log("checkGmailForAbsence は廃止されました。labelNewAbsenceEmails に移行済みです。");
  labelNewAbsenceEmails();
}
