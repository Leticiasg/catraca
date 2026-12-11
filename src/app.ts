import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify from 'fastify';
import type pg from 'pg';
import { registerAuth } from './auth.ts';
import { layout } from './html.ts';

export async function buildApp(pool: pg.Pool) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  await app.register(cookie);
  await app.register(formbody);
  registerAuth(app, pool);

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok' };
  });

  // Página inicial mínima; vira a vitrine na F03.
  app.get('/', async (req, reply) => reply.type('text/html').send(layout('Início', '<h1>Catraca</h1>', req.user)));

  // Placeholder da área de organizador; substituído pela lista de eventos na F02.
  app.get('/organizador/eventos', async (req, reply) =>
    reply.type('text/html').send(layout('Meus eventos', '<h1>Meus eventos</h1>', req.user)),
  );

  return app;
}
