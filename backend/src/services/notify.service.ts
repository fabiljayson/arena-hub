import { query } from '../database/pool.js';

export async function notifyUser(userId: number, type: string, title: string, body: string | null, data?: unknown) {
  await query(
    'INSERT INTO notifications (user_id, type, title, body, data) VALUES (?,?,?,?,?)',
    [userId, type, title, body, data ? JSON.stringify(data) : null],
  );
}
