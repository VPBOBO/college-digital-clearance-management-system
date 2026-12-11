import 'dotenv/config';
import { pool } from '../src/db.js';

const mode = (process.argv[2] || 'fresh').toLowerCase();
const VALID_MODES = new Set(['fresh', 'deficiency', 'almost-done']);
if (!VALID_MODES.has(mode)) {
  console.error(`Unknown mode "${mode}". Use: fresh | deficiency | almost-done`);
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing demo reset in production mode.');
}
const url = new URL(process.env.DATABASE_URL);
const dbName = url.pathname.replace(/^\//, '');
const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
if (!localHosts.has(url.hostname) || !dbName.endsWith('_dev')) {
  throw new Error(`Refusing reset: target ${url.hostname}/${dbName} is not a local *_dev database.`);
}

const client = await pool.connect();
try {
  await client.query('BEGIN');

  // 1. Clear decision history safely (triggers re-enabled inside same transaction)
  await client.query('ALTER TABLE processing_history_events DISABLE TRIGGER USER');
  await client.query('ALTER TABLE instructor_processing_history_events DISABLE TRIGGER USER');
  await client.query('DELETE FROM processing_history_events');
  await client.query('DELETE FROM instructor_processing_history_events');
  await client.query('ALTER TABLE processing_history_events ENABLE TRIGGER USER');
  await client.query('ALTER TABLE instructor_processing_history_events ENABLE TRIGGER USER');

  // 2. Reset all clearance items to Pending
  await client.query(`UPDATE clearance_requirement_records SET status = 'Pending', updated_at = NOW()`);
  await client.query(`UPDATE instructor_clearance_records SET status = 'Pending', updated_at = NOW()`);

  // 3. Apply scenario presets for juan.delacruz
  const reqRes = await client.query(`
    SELECT cr.id
      FROM clearance_requests cr
      JOIN student_profiles sp ON sp.id = cr.student_profile_id
      JOIN user_accounts ua ON ua.id = sp.user_id
     WHERE ua.username = 'juan.delacruz'
     ORDER BY cr.id DESC
     LIMIT 1
  `);

  if (reqRes.rowCount === 1 && mode !== 'fresh') {
    const requestId = reqRes.rows[0].id;
    const actors = await client.query(
      `SELECT id, username FROM user_accounts WHERE username IN ('librarian', 'admin')`
    );
    const byUser = Object.fromEntries(actors.rows.map((r) => [r.username, r.id]));
    const fallbackActor = byUser.librarian || byUser.admin;

    const officeItems = (await client.query(`
      SELECT id, office_code_snapshot, office_name_snapshot
        FROM clearance_requirement_records
       WHERE clearance_request_id = $1
       ORDER BY id
    `, [requestId])).rows;

    const libItem =
      officeItems.find((r) => /lib/i.test(`${r.office_code_snapshot || ''} ${r.office_name_snapshot || ''}`)) ||
      officeItems[0];

    if (mode === 'deficiency' && libItem) {
      // 1 flagged deficiency (Librarian) + 2 approved office items for a realistic mid-clearance screen
      await client.query(
        `UPDATE clearance_requirement_records SET status = 'Rejected', updated_at = NOW() WHERE id = $1`,
        [libItem.id]
      );
      await client.query(
        `INSERT INTO processing_history_events
           (requirement_record_id, actor_user_id, previous_status, new_status, remark)
         VALUES ($1, $2, 'Pending', 'Rejected', $3)`,
        [libItem.id, fallbackActor, 'Unreturned library book: Clean Code (demo deficiency).']
      );

      for (const item of officeItems.filter((r) => r.id !== libItem.id).slice(0, 2)) {
        await client.query(
          `UPDATE clearance_requirement_records SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
          [item.id]
        );
        await client.query(
          `INSERT INTO processing_history_events
             (requirement_record_id, actor_user_id, previous_status, new_status, remark)
           VALUES ($1, $2, 'Pending', 'Approved', 'Cleared (demo preset).')`,
          [item.id, byUser.admin || fallbackActor]
        );
      }
    }

    if (mode === 'almost-done') {
      // Approve every instructor item and every office item EXCEPT the librarian item (17/18)
      const instItems = (await client.query(`
        SELECT id, instructor_user_id
          FROM instructor_clearance_records
         WHERE clearance_request_id = $1
         ORDER BY id
      `, [requestId])).rows;

      for (const item of instItems) {
        await client.query(
          `UPDATE instructor_clearance_records SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
          [item.id]
        );
        await client.query(
          `INSERT INTO instructor_processing_history_events
             (instructor_record_id, actor_user_id, previous_status, new_status, remark)
           VALUES ($1, $2, 'Pending', 'Approved', 'Cleared (demo preset).')`,
          [item.id, item.instructor_user_id]
        );
      }

      for (const item of officeItems.filter((r) => !libItem || r.id !== libItem.id)) {
        await client.query(
          `UPDATE clearance_requirement_records SET status = 'Approved', updated_at = NOW() WHERE id = $1`,
          [item.id]
        );
        await client.query(
          `INSERT INTO processing_history_events
             (requirement_record_id, actor_user_id, previous_status, new_status, remark)
           VALUES ($1, $2, 'Pending', 'Approved', 'Cleared (demo preset).')`,
          [item.id, byUser.admin || fallbackActor]
        );
      }
    }
  }

  const summary = await client.query(`
    SELECT status, COUNT(*)::int AS count
      FROM (
        SELECT crr.status
          FROM clearance_requirement_records crr
          JOIN clearance_requests cr ON cr.id = crr.clearance_request_id
          JOIN student_profiles sp ON sp.id = cr.student_profile_id
          JOIN user_accounts ua ON ua.id = sp.user_id
         WHERE ua.username = 'juan.delacruz'
        UNION ALL
        SELECT icr.status
          FROM instructor_clearance_records icr
          JOIN clearance_requests cr ON cr.id = icr.clearance_request_id
          JOIN student_profiles sp ON sp.id = cr.student_profile_id
          JOIN user_accounts ua ON ua.id = sp.user_id
         WHERE ua.username = 'juan.delacruz'
      ) s
     GROUP BY status
  `);

  await client.query('COMMIT');
  const counts = Object.fromEntries(summary.rows.map((r) => [r.status, r.count]));
  console.log(
    `[${dbName}] Demo state "${mode}" ready for juan.delacruz -> ` +
    `Approved: ${counts.Approved || 0}, Rejected: ${counts.Rejected || 0}, Pending: ${counts.Pending || 0}`
  );
} catch (err) {
  await client.query('ROLLBACK');
  throw err;
} finally {
  client.release();
  await pool.end();
}
