import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify from 'fastify';
import type pg from 'pg';
import { registerAuth } from './auth.ts';
import { registerCheckin } from './checkin.ts';
import { registerDashboard } from './dashboard.ts';
import { registerEvents } from './events.ts';
import { partnerApi } from './partner-api.ts';
import { registerSales } from './sales.ts';

export async function buildApp(pool: pg.Pool) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  await app.register(cookie);
  await app.register(formbody);
  registerAuth(app, pool);

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok' };
  });

  const { managePage } = registerEvents(app, pool);
  registerSales(app, pool);
  registerCheckin(app, pool, managePage);
  registerDashboard(pool);
  await app.register(partnerApi, { prefix: '/api/partner', pool });

  return app;
}
