/**
 * ID生成ユーティリティ
 * GAS環境ではcryptoが使えないため Utilities.getUuid() を利用
 */

/** UUID v4 を生成 */
function generateUuid(): string {
  return Utilities.getUuid();
}

/** プレフィックス付きIDを生成 (例: "WRK-xxxx", "LN-xxxx") */
function generatePrefixedId(prefix: string): string {
  const uuid = Utilities.getUuid().replace(/-/g, "").substring(0, 8).toUpperCase();
  return `${prefix}-${uuid}`;
}

/** ワーカーID生成 */
function generateWorkerId(): string {
  return generatePrefixedId("WRK");
}

/** ラインID生成 */
function generateLineId(): string {
  return generatePrefixedId("LN");
}

/** 提案ID生成 */
function generateProposalId(): string {
  return generatePrefixedId("PRP");
}

/** ドラフトID生成 */
function generateDraftId(): string {
  return generatePrefixedId("DFT");
}

/** ログID生成 */
function generateLogId(): string {
  return generatePrefixedId("LOG");
}

/** 配置ID生成 */
function generateAssignmentId(): string {
  return generatePrefixedId("ASG");
}
