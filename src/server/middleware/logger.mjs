/**
 * Structured JSON request logger.
 * Skips verbose request logs when `JPF_QUIET=1`.
 */
export function logRequest({ method, path, status, durationMs, userId = null, ip = '' }) {
  if (process.env.JPF_QUIET === '1') return;
  const entry = {
    ts: new Date().toISOString(),
    method,
    path,
    status,
    durationMs
  };
  if (userId) entry.userId = userId;
  if (ip) entry.ip = ip;
  console.log(JSON.stringify(entry));
}
