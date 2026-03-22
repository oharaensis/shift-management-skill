/**
 * Agent Auth Service
 * VPS上のOpenClawエージェントからのAPIリクエストを認証・記録する。
 *
 * 旧 openclawService.ts を置き換え。
 * GASはもはやOpenClawを呼び出さない。代わりにVPSのOpenClawが
 * GASのAPIエンドポイントをポーリング/呼び出しする。
 */

/**
 * VPSエージェントから送られたAPIキーを検証する
 * @param key リクエストヘッダーまたはbodyに含まれるAPIキー
 * @returns true ならば認証OK
 */
function validateAgentApiKey(key: string): boolean {
  const expected = getAgentApiKey();
  if (!expected) {
    Logger.log("WARNING: AGENT_API_KEY が未設定です。全リクエストを拒否します。");
    return false;
  }
  return key === expected;
}

/**
 * エージェントAPIリクエストを監査ログに記録する
 * @param action 実行されたアクション名
 * @param params リクエストパラメータ（ログ用に先頭500文字まで）
 */
function logAgentRequest(action: string, params: object): void {
  writeAuditLog({
    action: `AGENT_API_${action.toUpperCase()}`,
    actor: "vps_agent",
    target: action,
    detail: JSON.stringify(params).substring(0, 500),
  });
}
