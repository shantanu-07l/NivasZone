const { AsyncLocalStorage } = require("node:async_hooks");
const mongoose = require("mongoose");

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_MAX_COMMIT_RETRIES = 3;
const MAX_ALLOWED_RETRIES = 5;
const BASE_RETRY_DELAY_MS = 25;
const MAX_RETRY_DELAY_MS = 1000;

const transactionSessionStorage = new AsyncLocalStorage();

/**
 * Custom error used inside a transaction callback to abort cleanly
 * without triggering retry attempts (e.g., validation or overlap conflicts).
 */
class TransactionAbortError extends Error {
  constructor(code, message, meta = {}) {
    super(message);
    this.name = "TransactionAbortError";
    this.code = code;
    this.meta = meta;
    this.isTransactionAbort = true;
  }
}

const clampRetries = (value, defaultValue) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultValue;
  }
  return Math.min(MAX_ALLOWED_RETRIES, Math.max(0, Math.floor(value)));
};

const collectErrorChain = (err, maxDepth = 3) => {
  const chain = [];
  let current = err;
  let depth = 0;
  while (current && depth < maxDepth) {
    chain.push(current);
    current = current.cause;
    depth++;
  }
  return chain;
};

const hasErrorLabel = (err, label) => {
  for (const current of collectErrorChain(err)) {
    if (typeof current.hasErrorLabel === "function" && current.hasErrorLabel(label)) {
      return true;
    }
    if (Array.isArray(current.errorLabels) && current.errorLabels.includes(label)) {
      return true;
    }
  }
  return false;
};

const isNonRetryableError = (err) => {
  if (!err) return true;
  return collectErrorChain(err).some(
    (current) =>
      Boolean(current.isTransactionAbort) ||
      current.name === "ValidationError" ||
      current.name === "CastError" ||
      current.code === 11000
  );
};

const isRetryableTransactionError = (err) => {
  if (isNonRetryableError(err)) return false;
  return collectErrorChain(err).some(
    (current) =>
      hasErrorLabel(current, "TransientTransactionError") ||
      current.code === 112 ||
      current.codeName === "WriteConflict"
  );
};

const isUnknownCommitResultError = (err) => {
  if (!err || isNonRetryableError(err)) return false;
  return hasErrorLabel(err, "UnknownTransactionCommitResult");
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getBackoffMs = (attempt) => {
  const exponential = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 25);
  return Math.min(MAX_RETRY_DELAY_MS, exponential + jitter);
};

/**
 * Executes a callback inside a MongoDB transaction with bounded retries.
 * Never retries indefinitely, aborts immediately on business/validation errors,
 * and avoids nested transactions by reusing any active outer session.
 *
 * @param {(session: import("mongoose").ClientSession) => Promise<T>} fn
 * @param {{ maxRetries?: number, maxCommitRetries?: number, session?: import("mongoose").ClientSession }} [options]
 * @returns {Promise<T>}
 * @template T
 */
async function withTransaction(fn, options = {}) {
  const activeSession = options.session || transactionSessionStorage.getStore();
  if (activeSession && typeof activeSession.inTransaction === "function" && activeSession.inTransaction()) {
    return await fn(activeSession);
  }

  const maxRetries = clampRetries(options.maxRetries, DEFAULT_MAX_RETRIES);
  const maxCommitRetries = clampRetries(options.maxCommitRetries, DEFAULT_MAX_COMMIT_RETRIES);

  const session = await mongoose.startSession();
  try {
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let result;

      try {
        session.startTransaction({
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" },
        });

        result = await transactionSessionStorage.run(session, () => fn(session));
      } catch (err) {
        if (session.inTransaction()) {
          try {
            await session.abortTransaction();
          } catch (abortErr) {
            console.error("Failed to abort transaction:", abortErr);
          }
        }

        if (isRetryableTransactionError(err) && attempt < maxRetries) {
          lastError = err;
          await sleep(getBackoffMs(attempt));
          continue;
        }

        if (isRetryableTransactionError(err)) {
          const exhaustedError = new Error(
            "Transaction failed after maximum retry attempts due to write conflict."
          );
          exhaustedError.code = "TRANSACTION_RETRY_EXHAUSTED";
          exhaustedError.cause = err;
          throw exhaustedError;
        }

        throw err;
      }

      // Commit with bounded retries for UnknownTransactionCommitResult
      let retryWholeTransaction = false;
      for (let commitAttempt = 0; commitAttempt <= maxCommitRetries; commitAttempt++) {
        try {
          await session.commitTransaction();
          return result;
        } catch (commitErr) {
          if (isUnknownCommitResultError(commitErr) && commitAttempt < maxCommitRetries) {
            lastError = commitErr;
            await sleep(getBackoffMs(commitAttempt));
            continue;
          }

          if (isRetryableTransactionError(commitErr) && attempt < maxRetries) {
            lastError = commitErr;
            if (session.inTransaction()) {
              try {
                await session.abortTransaction();
              } catch (abortErr) {
                console.error("Failed to abort transaction after commit error:", abortErr);
              }
            }
            retryWholeTransaction = true;
            await sleep(getBackoffMs(attempt));
            break;
          }

          if (isUnknownCommitResultError(commitErr) || isRetryableTransactionError(commitErr)) {
            const exhaustedError = new Error(
              "Transaction commit failed after maximum retry attempts."
            );
            exhaustedError.code = "TRANSACTION_RETRY_EXHAUSTED";
            exhaustedError.cause = commitErr;
            throw exhaustedError;
          }

          throw commitErr;
        }
      }

      if (retryWholeTransaction) {
        continue;
      }
    }

    const exhaustedError = new Error(
      "Transaction failed after maximum retry attempts."
    );
    exhaustedError.code = "TRANSACTION_RETRY_EXHAUSTED";
    exhaustedError.cause = lastError;
    throw exhaustedError;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  withTransaction,
  TransactionAbortError,
  isNonRetryableError,
  isRetryableTransactionError,
  isUnknownCommitResultError,
};
