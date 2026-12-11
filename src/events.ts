import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { esc, formatMoney, layout, notFound } from './html.ts';
import { renderManagementBlocks } from './management.ts';

export type EventStatus = 'draft' | 'published' | 'cancelled';
export type Event = {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
};
export type EventInput = { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number };
type Form = Record<string, string | undefined>;

// Extensões de outras features, executadas na mesma transação, com a linha do evento travada.
export const editValidators: Array<(client: pg.PoolClient, event: Event, input: EventInput) => Promise<string | null>> = [];
export const onCancel: Array<(client: pg.PoolClient, eventId: string) => Promise<void>> = [];

const STATUS_LABEL: Record<EventStatus, string> = { draft: 'Rascunho', published: 'Publicado', cancelled: 'Cancelado' };

export function parseEventForm(f: Form): EventInput | string {
  const name = f.name?.trim() ?? '';
  const venue = f.venue?.trim() ?? '';
  const startsAtRaw = f.startsAt?.trim() ?? '';
  const capacityRaw = f.capacity?.trim() ?? '';
  const priceRaw = f.price?.trim() ?? '';
  if (!name || !venue || !startsAtRaw || !capacityRaw || !priceRaw) return 'Preencha todos os campos';
  const startsAt = new Date(startsAtRaw); // sem fuso no texto: vale o TZ do processo (America/Sao_Paulo)
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) return 'Data de início precisa estar no futuro';
  if (!/^\d+$/.test(capacityRaw) || Number(capacityRaw) < 1) return 'Lotação precisa ser um inteiro maior ou igual a 1';
  const price = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(priceRaw);
  const priceCents = price ? Number(price[1]) * 100 + Number((price[2] ?? '0').padEnd(2, '0')) : 0;
  if (priceCents <= 0) return 'Preço precisa ser maior que zero';
  return { name, startsAt, venue, capacity: Number(capacityRaw), priceCents };
}

export async function getOwnEvent(pool: pg.Pool, userId: string, eventId: string): Promise<Event | null> {
  const { rows } = await pool.query<Event>('SELECT * FROM events WHERE id = $1 AND organizer_id = $2', [eventId, userId]);
  return rows[0] ?? null;
}

async function withLockedOwnEvent<T>(
  pool: pg.Pool,
  userId: string,
  eventId: string,
  fn: (client: pg.PoolClient, event: Event) => Promise<T>,
): Promise<T | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<Event>('SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE', [eventId, userId]);
    const result = rows[0] ? await fn(client, rows[0]) : null;
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function cancelEvent(client: pg.PoolClient, eventId: string): Promise<boolean> {
  const { rowCount } = await client.query("UPDATE events SET status = 'cancelled' WHERE id = $1 AND status = 'published'", [eventId]);
  if (!rowCount) return false;
  for (const hook of onCancel) await hook(client, eventId);
  return true;
}

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const formatDate = (d: Date) => d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function eventForm(action: string, f: Form, button: string) {
  return `<form method="post" action="${action}">
    <label>Nome <input name="name" value="${esc(f.name)}"></label>
    <label>Início <input name="startsAt" type="datetime-local" value="${esc(f.startsAt)}"></label>
    <label>Local <input name="venue" value="${esc(f.venue)}"></label>
    <label>Lotação <input name="capacity" inputmode="numeric" value="${esc(f.capacity)}"></label>
    <label>Preço (R$) <input name="price" inputmode="decimal" value="${esc(f.price)}"></label>
    <button>${button}</button>
  </form>`;
}

const alert = (msg: string) => (msg ? `<p role="alert">${esc(msg)}</p>` : '');

export function registerEvents(app: FastifyInstance, pool: pg.Pool) {
  // A guarda de /organizador (F01) já garante organizador logado nestas rotas.
  const uid = (req: FastifyRequest) => req.user!.id;

  async function listPage(req: FastifyRequest, reply: FastifyReply, f: Form = {}, error = '', code = 200) {
    const { rows } = await pool.query<Event>('SELECT * FROM events WHERE organizer_id = $1 ORDER BY starts_at', [uid(req)]);
    const items = rows
      .map((e) => `<li><a href="/organizador/eventos/${esc(e.id)}">${esc(e.name)}</a> · ${esc(formatDate(e.starts_at))} · ${STATUS_LABEL[e.status]}</li>`)
      .join('');
    const body = `<h1>Meus eventos</h1><ul>${items || '<li>Nenhum evento ainda.</li>'}</ul>
      <h2>Novo evento</h2>${alert(error)}${eventForm('/organizador/eventos', f, 'Criar evento')}`;
    return reply.code(code).type('text/html').send(layout('Meus eventos', body, req.user));
  }

  async function managePage(req: FastifyRequest, reply: FastifyReply, event: Event, error = '', code = 200, f?: Form) {
    const editable = event.status !== 'cancelled';
    const values = f ?? {
      name: event.name,
      startsAt: toLocalInput(event.starts_at),
      venue: event.venue,
      capacity: String(event.capacity),
      price: (event.price_cents / 100).toFixed(2).replace('.', ','),
    };
    const base = `/organizador/eventos/${esc(event.id)}`;
    const body = `<h1>${esc(event.name)}</h1>
      <p>Status: ${STATUS_LABEL[event.status]}</p>
      <ul>
        <li>Início: ${esc(formatDate(event.starts_at))}</li>
        <li>Local: ${esc(event.venue)}</li>
        <li>Lotação: ${event.capacity}</li>
        <li>Preço: ${formatMoney(event.price_cents)}</li>
      </ul>
      ${event.status === 'draft' ? `<form method="post" action="${base}/publicar"><button>Publicar</button></form>` : ''}
      ${event.status === 'published' ? `<form method="post" action="${base}/cancelar"><button>Cancelar evento</button></form>` : ''}
      ${editable ? `<h2>Editar</h2>${alert(error)}${eventForm(base, values, 'Salvar')}` : alert(error)}
      ${await renderManagementBlocks(event, req)}`;
    return reply.code(code).type('text/html').send(layout(event.name, body, req.user));
  }

  app.get('/organizador/eventos', async (req, reply) => listPage(req, reply));

  app.post('/organizador/eventos', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const input = parseEventForm(f);
    if (typeof input === 'string') return listPage(req, reply, f, input, 422);
    const id = `evt_${randomBytes(4).toString('hex')}`;
    await pool.query(
      'INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, uid(req), input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
    );
    return reply.redirect(`/organizador/eventos/${id}`, 303);
  });

  app.get<{ Params: { id: string } }>('/organizador/eventos/:id', async (req, reply) => {
    const event = await getOwnEvent(pool, uid(req), req.params.id);
    return event ? managePage(req, reply, event) : notFound(reply, req.user);
  });

  app.post<{ Params: { id: string } }>('/organizador/eventos/:id', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const result = await withLockedOwnEvent(pool, uid(req), req.params.id, async (client, event) => {
      if (event.status === 'cancelled') return { event, code: 409, error: 'Evento cancelado não pode ser editado' };
      const input = parseEventForm(f);
      if (typeof input === 'string') return { event, code: 422, error: input };
      for (const validate of editValidators) {
        const error = await validate(client, event, input);
        if (error) return { event, code: 422, error };
      }
      await client.query(
        'UPDATE events SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6 WHERE id = $1',
        [event.id, input.name, input.startsAt, input.venue, input.capacity, input.priceCents],
      );
      return { event, code: 303, error: '' };
    });
    if (!result) return notFound(reply, req.user);
    if (result.code === 303) return reply.redirect(`/organizador/eventos/${result.event.id}`, 303);
    return managePage(req, reply, result.event, result.error, result.code, result.code === 422 ? f : undefined);
  });

  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/publicar', async (req, reply) => {
    const result = await withLockedOwnEvent(pool, uid(req), req.params.id, async (client, event) => {
      if (event.status === 'cancelled') return { event, ok: false };
      await client.query("UPDATE events SET status = 'published' WHERE id = $1 AND status = 'draft'", [event.id]);
      return { event, ok: true };
    });
    if (!result) return notFound(reply, req.user);
    if (!result.ok) return managePage(req, reply, result.event, 'Evento cancelado não pode ser publicado', 409);
    return reply.redirect(`/organizador/eventos/${result.event.id}`, 303);
  });

  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/cancelar', async (req, reply) => {
    const result = await withLockedOwnEvent(pool, uid(req), req.params.id, async (client, event) => ({
      event,
      ok: await cancelEvent(client, event.id),
    }));
    if (!result) return notFound(reply, req.user);
    if (!result.ok) return managePage(req, reply, result.event, 'Só evento publicado pode ser cancelado', 409);
    return reply.redirect(`/organizador/eventos/${result.event.id}`, 303);
  });

  return { managePage };
}
