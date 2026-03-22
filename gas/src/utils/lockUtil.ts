/**
 * 同時アクセス制御ユーティリティ
 * GAS の LockService を使って排他制御を行う
 */

/** スクリプト全体のロックを取得して処理を実行 */
function withScriptLock<T>(fn: () => T, timeoutMs: number = 30000): T {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(timeoutMs);
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** ドキュメント単位のロックを取得して処理を実行 */
function withDocumentLock<T>(fn: () => T, timeoutMs: number = 30000): T {
  const lock = LockService.getDocumentLock();
  if (!lock) {
    // ドキュメントに紐付かない場合はスクリプトロックにフォールバック
    return withScriptLock(fn, timeoutMs);
  }
  try {
    lock.waitLock(timeoutMs);
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** ユーザー単位のロックを取得して処理を実行 */
function withUserLock<T>(fn: () => T, timeoutMs: number = 10000): T {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(timeoutMs);
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * リトライ付きロック取得
 * ロック取得に失敗した場合、指定回数までリトライする
 */
function withRetryLock<T>(
  fn: () => T,
  maxRetries: number = 3,
  retryIntervalMs: number = 2000
): T {
  const lock = LockService.getScriptLock();
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      lock.waitLock(10000);
      try {
        return fn();
      } finally {
        lock.releaseLock();
      }
    } catch (e) {
      lastError = e as Error;
      if (attempt < maxRetries) {
        Utilities.sleep(retryIntervalMs);
      }
    }
  }

  throw new Error(`ロック取得に${maxRetries + 1}回失敗しました: ${lastError?.message}`);
}
