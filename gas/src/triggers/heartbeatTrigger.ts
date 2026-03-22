/**
 * ハートビートトリガー（簡素化版）
 *
 * アーキテクチャ変更に伴い、自律巡回ロジックはすべてVPS上のOpenClawに移行。
 * このファイルはトリガーとしては自動登録されない。
 * 手動テスト用・デバッグ用のスタブのみ残す。
 *
 * VPSのOpenClawエージェントが:
 * - スケジュールに従って巡回を実行
 * - GAS APIを通じてデータを取得
 * - 分析結果に基づいてGAS APIでアクション実行（Discord通知、配置更新など）
 */

/**
 * ハートビートメインエントリポイント（手動テスト用）
 *
 * 注意: installTriggers() では登録されない。
 * スクリプトエディタから手動実行するか、VPSからAPI経由で呼び出す。
 */
function heartbeatMain(): void {
  Logger.log("heartbeatMain が呼び出されました（手動テスト）");
  Logger.log(`現在時刻: ${new Date().toISOString()}`);

  writeAuditLog({
    action: "HEARTBEAT_MANUAL_TEST",
    actor: "admin",
    target: "heartbeat",
    detail: "手動ハートビート実行（VPSが本番スケジューリングを担当）",
  });
}

/**
 * executeHeartbeat（手動テスト用スタブ）
 *
 * 本番ではVPSのOpenClawが巡回を実行するため、
 * このGAS関数はデバッグ目的でのみ使用する。
 */
function executeHeartbeat(patrolType: string): void {
  Logger.log(`executeHeartbeat が呼び出されました: patrolType=${patrolType}`);

  writeAuditLog({
    action: "HEARTBEAT_STUB",
    actor: "admin",
    target: patrolType,
    detail: `ハートビートスタブ実行。本番巡回はVPS側のOpenClawが担当します。`,
  });
}
