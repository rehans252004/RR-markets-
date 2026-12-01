import crypto from 'crypto';
import type { Database } from 'better-sqlite3';

interface ErrorRecord {
  id: string;
  scope: string;
  message: string;
  timestamp: string;
}

const recentErrors: ErrorRecord[] = [];

export function logAuditEvent(
  db: Database,
  params: {
    userId?: string | null;
    action: string;
    targetType: string;
    targetId: string;
    details?: Record<string, unknown> | string;
    ipAddress?: string;
  }
): void {
  try {
    const detailsStr =
      typeof params.details === 'string'
        ? params.details
        : JSON.stringify(params.details ?? {});
    db.prepare(
      `INSERT INTO audit_logs (id, user_id, action, target_type, target_id, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.userId ?? null,
      params.action,
      params.targetType,
      params.targetId,
      detailsStr.slice(0, 1000),
      params.ipAddress ?? null,
      new Date().toISOString()
    );
  } catch (err) {
    recordServerError('audit_logger', err);
  }
}

export function recordServerError(scope: string, error: unknown): void {
  const message =
    error instanceof Error ? error.message : String(error ?? 'Unknown error');
  recentErrors.unshift({
    id: crypto.randomUUID(),
    scope,
    message: message.slice(0, 400),
    timestamp: new Date().toISOString(),
  });
  if (recentErrors.length > 100) {
    recentErrors.length = 100;
  }
}

export function getRecentErrors(): ErrorRecord[] {
  return [...recentErrors];
}
