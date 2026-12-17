export async function withTransaction(poolOrClient, fn) {
  const isPool = typeof poolOrClient.connect === 'function';
  const client = isPool ? await poolOrClient.connect() : poolOrClient;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Keep the original error if rollback also fails.
    }
    throw error;
  } finally {
    if (isPool && client) {
      client.release();
    }
  }
}

export async function checkDatabaseConnection(poolOrClient) {
  const { rows } = await poolOrClient.query('SELECT 1 AS ok');
  return rows[0]?.ok === 1;
}
