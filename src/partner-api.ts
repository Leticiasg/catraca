import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { availableSeats } from './sales.ts';

const digest = (s: string) => createHash('sha256').update(s).digest();

// Sem PARTNER_API_KEY definida, nenhuma chave vale.
function validKey(header: string | string[] | undefined): boolean {
  const key = process.env.PARTNER_API_KEY;
  if (!key || typeof header !== 'string') return false;
  return timingSafeEqual(digest(header), digest(key));
}

export async function partnerApi(app: FastifyInstance, opts: { pool: pg.Pool }) {
  const { pool } = opts;

  // onRequest roda antes da leitura do corpo: a chave vem antes do 422.
  app.addHook('onRequest', async (req, reply) => {
    if (!validKey(req.headers['x-api-key'])) return reply.code(401).send({ error: 'unauthorized' });
  });

  // Erros de leitura do corpo (JSON mal formado, vazio, tipo não aceito) viram o 422 do contrato.
  app.setErrorHandler((err: { statusCode?: number }, _req, reply) => {
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) return reply.code(422).send({ error: 'invalid_request' });
    throw err;
  });

  app.get('/events', async () => {
    const { rows } = await pool.query<{ id: string; name: string; starts_at: Date; price_cents: number }>(
      "SELECT id, name, starts_at, price_cents FROM events WHERE status = 'published' ORDER BY starts_at",
    );
    return Promise.all(
      rows.map(async (e) => ({
        id: e.id,
        name: e.name,
        startsAt: e.starts_at.toISOString(),
        priceCents: e.price_cents,
        availableSeats: await availableSeats(pool, e.id),
      })),
    );
  });
}
