/**
 * OpenClaw Service (廃止済みスタブ)
 *
 * このファイルはアーキテクチャ変更に伴い廃止されました。
 * GASはもはやOpenClawを呼び出しません。
 * VPS上のOpenClawエージェントがGASのAPIエンドポイントをポーリングします。
 *
 * 認証・ログ機能は agentAuthService.ts に移行しました。
 *
 * 旧関数の呼び出しが残っている箇所でコンパイルエラーにならないよう、
 * スタブとして残しています。すべての関数は例外をスローします。
 */

/** @deprecated agentAuthService.ts に移行済み */
function callOpenClawApi(_request: unknown): never {
  throw new Error("callOpenClawApi は廃止されました。VPSエージェントがGAS APIをポーリングする構成に変更されています。");
}

/** @deprecated VPS側で実行されます */
function chatWithAgent(_message: string, _sessionId: string, _context?: unknown): never {
  throw new Error("chatWithAgent は廃止されました。チャット処理はVPS側のOpenClawで実行されます。");
}

/** @deprecated VPS側で実行されます */
function analyzeAbsenceEmail(_emailData: unknown): never {
  throw new Error("analyzeAbsenceEmail は廃止されました。メール分析はVPS側のOpenClawで実行されます。");
}

/** @deprecated VPS側で実行されます */
function generateAssignmentProposal(_params: unknown): never {
  throw new Error("generateAssignmentProposal は廃止されました。提案生成はVPS側のOpenClawで実行されます。");
}

/** @deprecated VPS側で実行されます */
function heartbeatPatrol(_patrolType: string): never {
  throw new Error("heartbeatPatrol は廃止されました。ハートビート巡回はVPS側のOpenClawで実行されます。");
}

/** @deprecated VPS側で実行されます */
function saveAgentMemory(_key: string, _value: unknown): never {
  throw new Error("saveAgentMemory は廃止されました。メモリ操作はVPS側のOpenClawで実行されます。");
}

/** @deprecated VPS側で実行されます */
function loadAgentMemory(_key: string): never {
  throw new Error("loadAgentMemory は廃止されました。メモリ操作はVPS側のOpenClawで実行されます。");
}
