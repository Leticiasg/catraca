import Fastify from 'fastify';
import type pg from 'pg';

export function buildApp(pool: pg.Pool) {
  const app = Fastify({ logger: true });
  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok' };
  });
  return app;
}
