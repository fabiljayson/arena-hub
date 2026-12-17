import { query, queryOne } from '../database/pool.js';
import { sendMail } from './email.service.js';

interface EmailPayload {
  subject: string;
  text: string;
  html?: string;
}

/**
 * Outbox DB : enqueue un email. Le worker in-process (startNotificationWorker)
 * le délivre avec retries + backoff exponentiel. Jamais d'email dans une transaction.
 */
export async function enqueueEmail(userId: number | null, kind: string, payload: EmailPayload) {
  await query(
    'INSERT INTO notification_jobs (user_id, kind, payload) VALUES (?,?,?)',
    [userId, kind, JSON.stringify(payload)],
  );
}

const MAX_ATTEMPTS = 5;
const POLL_MS = 15_000;

let timer: NodeJS.Timeout | null = null;
let running = false;

async function processDueJobs() {
  if (running) return;
  running = true;
  try {
    const jobs = await query<{
      id: number; user_id: number | null; kind: string;
      payload: EmailPayload | string; attempts: number;
    }>(
      `SELECT id, user_id, kind, payload, attempts FROM notification_jobs
       WHERE status = 'pending' AND next_attempt_at <= NOW()
       ORDER BY id LIMIT 20`,
    );
    for (const job of jobs) {
      const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
      try {
        let to: string | null = null;
        if (job.user_id) {
          const u = await queryOne<{ email: string }>(
            'SELECT email FROM users WHERE id = ? AND deleted_at IS NULL', [job.user_id]);
          to = u?.email ?? null;
        }
        if (!to) throw new Error('Destinataire introuvable');
        await sendMail({ to, subject: payload.subject, text: payload.text, html: payload.html });
        await query(
          `UPDATE notification_jobs SET status='done', processed_at=NOW(), last_error=NULL WHERE id=?`,
          [job.id]);
      } catch (e) {
        const attempts = job.attempts + 1;
        const backoffMin = Math.min(60, 2 ** attempts);
        const failed = attempts >= MAX_ATTEMPTS;
        await query(
          `UPDATE notification_jobs
           SET attempts=?, status=?, last_error=?,
               next_attempt_at = DATE_ADD(NOW(), INTERVAL ? MINUTE),
               processed_at = ${failed ? 'NOW()' : 'NULL'}
           WHERE id=?`,
          [attempts, failed ? 'failed' : 'pending',
            (e instanceof Error ? e.message : String(e)).slice(0, 500), backoffMin, job.id]);
      }
    }
  } catch (e) {
    console.error('[jobs] erreur worker', e);
  } finally {
    running = false;
  }
}

/** Démarre le worker in-process. À appeler uniquement côté serveur (pas en test). */
export function startNotificationWorker(intervalMs = POLL_MS) {
  if (timer) return;
  timer = setInterval(() => void processDueJobs(), intervalMs);
  timer.unref();
  void processDueJobs();
}
