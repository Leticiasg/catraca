import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { EMAIL } from './auth.ts';
import { availableSeats, purchase, type TicketStatus } from './sales.ts';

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

  app.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (req, reply) => {
    const body = req.body as { buyerEmail?: unknown; cardNumber?: unknown } | null;
    const buyerEmail = body?.buyerEmail;
    const cardNumber = body?.cardNumber;
    if (typeof buyerEmail !== 'string' || !EMAIL.test(buyerEmail) || typeof cardNumber !== 'string' || !/^\d{16}$/.test(cardNumber))
      return reply.code(422).send({ error: 'invalid_request' });
    const result = await purchase(pool, { eventId: req.params.eventId, buyerEmail, buyerUserId: null, cardNumber });
    if (result.ok) return reply.code(202).send({ ticketId: result.ticket.id, code: result.ticket.code, status: result.ticket.status });
    if (result.error === 'sold_out') return reply.code(409).send({ error: 'sold_out' });
    return reply.code(404).send({ error: 'event_not_available' });
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (req, reply) => {
    const { rows } = await pool.query<{ id: string; code: string; event_id: string; status: TicketStatus; checked_in: boolean }>(
      'SELECT id, code, event_id, status, checked_in_at IS NOT NULL AS checked_in FROM tickets WHERE id = $1',
      [req.params.ticketId],
    );
    const t = rows[0];
    if (!t) return reply.code(404).send({ error: 'ticket_not_found' });
    return { ticketId: t.id, code: t.code, eventId: t.event_id, status: t.status, checkedIn: t.checked_in };
  });
}
