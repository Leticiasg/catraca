import { randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { editValidators, formatDate, onCancel } from './events.ts';
import { drawGateway, scheduleGateway } from './gateway.ts';
import { esc, formatMoney, layout, notFound } from './html.ts';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type Ticket = {
  id: string;
  event_id: string;
  code: string;
  status: TicketStatus;
  price_cents: number;
  buyer_user_id: string | null;
  buyer_email: string;
  gateway_outcome: 'approved' | 'declined';
  gateway_due_at: Date;
  checked_in_at: Date | null;
  created_at: Date;
};
export type PurchaseInput = { eventId: string; buyerEmail: string; buyerUserId: string | null; cardNumber: string };
export type PurchaseResult = { ok: true; ticket: Ticket } | { ok: false; error: 'invalid_card' | 'event_not_available' | 'sold_out' };

export const STATUS_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

const OCCUPIED = "SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')";
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const newCode = () => Array.from({ length: 8 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');

export async function purchase(pool: pg.Pool, input: PurchaseInput): Promise<PurchaseResult> {
  const card = String(input.cardNumber ?? '').replace(/\s/g, '');
  if (!/^\d{16}$/.test(card)) return { ok: false, error: 'invalid_card' };
  const { outcome, delayMs } = drawGateway(card);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // A trava da linha do evento serializa as compras do mesmo evento: contagem e inserção não se intercalam.
    const { rows } = await client.query<{ status: string; capacity: number; price_cents: number }>(
      'SELECT status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE',
      [input.eventId],
    );
    const event = rows[0];
    if (!event || event.status !== 'published') {
      await client.query('ROLLBACK');
      return { ok: false, error: 'event_not_available' };
    }
    const occupied = (await client.query<{ n: number }>(OCCUPIED, [input.eventId])).rows[0].n;
    if (occupied >= event.capacity) {
      await client.query('ROLLBACK');
      return { ok: false, error: 'sold_out' };
    }
    let ticket: Ticket | undefined;
    while (!ticket) {
      const res = await client.query<Ticket>(
        `INSERT INTO tickets (id, event_id, code, status, price_cents, buyer_user_id, buyer_email, gateway_outcome, gateway_due_at)
         VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8) ON CONFLICT (code) DO NOTHING RETURNING *`,
        [
          `tkt_${randomBytes(6).toString('hex')}`,
          input.eventId,
          newCode(),
          event.price_cents,
          input.buyerUserId,
          input.buyerEmail,
          outcome,
          new Date(Date.now() + delayMs),
        ],
      );
      ticket = res.rows[0];
    }
    await client.query('COMMIT');
    scheduleGateway(pool, ticket);
    return { ok: true, ticket };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function availableSeats(pool: pg.Pool, eventId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT CASE WHEN e.status = 'cancelled' THEN 0
       ELSE e.capacity - (SELECT count(*) FROM tickets t WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed'))
     END::int AS n FROM events e WHERE e.id = $1`,
    [eventId],
  );
  return rows[0]?.n ?? 0;
}

// Registrados no carregamento do módulo (uma vez por processo), executados pela F02 com o evento travado.
editValidators.push(async (client, event, input) => {
  const occupied = (await client.query<{ n: number }>(OCCUPIED, [event.id])).rows[0].n;
  return input.capacity < occupied ? 'Lotação menor que as vagas ocupadas' : null;
});
onCancel.push(async (client, eventId) => {
  await client.query(
    `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
     WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
});

const alert = (msg: string) => (msg ? `<p role="alert">${esc(msg)}</p>` : '');

export function registerSales(app: FastifyInstance, pool: pg.Pool) {
  async function storefront(req: FastifyRequest, reply: FastifyReply, error = '', code = 200) {
    const { rows } = await pool.query<{ id: string; name: string; starts_at: Date; venue: string; price_cents: number; seats: number }>(
      `SELECT e.id, e.name, e.starts_at, e.venue, e.price_cents,
         e.capacity - (SELECT count(*) FROM tickets t WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed'))::int AS seats
       FROM events e WHERE e.status = 'published' ORDER BY e.starts_at`,
    );
    const user = req.user;
    const items = rows.map((e) => {
      let action = '';
      if (e.seats <= 0) action = '<p>Ingressos esgotados</p>';
      else if (!user) action = '<p><a href="/entrar">Entre para comprar</a></p>';
      else if (user.role === 'participant')
        action = `<form method="post" action="/eventos/${esc(e.id)}/comprar">
          <label>Número do cartão <input name="cardNumber" inputmode="numeric" autocomplete="cc-number"></label>
          <button>Comprar</button>
        </form>`;
      return `<li><h2>${esc(e.name)}</h2>
        <p>${esc(formatDate(e.starts_at))} · ${esc(e.venue)} · ${formatMoney(e.price_cents)} · Vagas: ${Math.max(0, e.seats)}</p>
        ${action}</li>`;
    });
    const body = `<h1>Eventos à venda</h1>${alert(error)}<ul>${items.join('') || '<li>Nenhum evento à venda.</li>'}</ul>`;
    return reply.code(code).type('text/html').send(layout('Eventos', body, user));
  }

  app.get('/', async (req, reply) => storefront(req, reply));

  app.post<{ Params: { id: string } }>('/eventos/:id/comprar', async (req, reply) => {
    const user = req.user;
    if (!user) return reply.redirect('/entrar', 303);
    if (user.role !== 'participant') return notFound(reply, user);
    const body = (req.body ?? {}) as Record<string, string | undefined>;
    const result = await purchase(pool, {
      eventId: req.params.id,
      buyerEmail: user.email,
      buyerUserId: user.id,
      cardNumber: body.cardNumber ?? '',
    });
    if (result.ok) return reply.redirect('/meus-ingressos', 303);
    if (result.error === 'invalid_card') return storefront(req, reply, 'Cartão precisa ter 16 dígitos', 422);
    if (result.error === 'sold_out') return storefront(req, reply, 'Ingressos esgotados', 409);
    return notFound(reply, user);
  });

  app.get('/meus-ingressos', async (req, reply) => {
    const user = req.user;
    if (!user) return reply.redirect('/entrar', 303);
    const { rows } = await pool.query<{ name: string; status: TicketStatus; code: string; price_cents: number }>(
      `SELECT e.name, t.status, t.code, t.price_cents FROM tickets t JOIN events e ON e.id = t.event_id
       WHERE t.buyer_user_id = $1 ORDER BY t.created_at DESC`,
      [user.id],
    );
    const lines = rows
      .map((t) => `<tr><td>${esc(t.name)}</td><td>${STATUS_LABEL[t.status]}</td><td>${esc(t.code)}</td><td>${formatMoney(t.price_cents)}</td></tr>`)
      .join('');
    const body = `<h1>Meus ingressos</h1>
      <table><thead><tr><th>Evento</th><th>Status</th><th>Código</th><th>Preço</th></tr></thead>
      <tbody>${lines || '<tr><td colspan="4">Nenhum ingresso ainda.</td></tr>'}</tbody></table>`;
    return reply.type('text/html').send(layout('Meus ingressos', body, user));
  });
}
