import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { checkIn, checkinMessage } from '../src/checkin.ts';
import { createPool, migrate } from '../src/db.ts';
import type { Event } from '../src/events.ts';
import { seed } from '../src/seed.ts';
import { form, login } from './helpers.ts';

const pool = createPool();
let app: FastifyInstance;
let a: string;
let b: string;
let orgA: string;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
  a = await login(app, 'org.a@catraca.test');
  b = await login(app, 'org.b@catraca.test');
  orgA = (await pool.query("SELECT id FROM users WHERE email = 'org.a@catraca.test'")).rows[0].id;
});
after(async () => {
  await app.close();
  await pool.end();
});

const hex = (n: number) => randomBytes(n).toString('hex');
async function newEvent(status = 'published') {
  const id = `evt_${hex(4)}`;
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     VALUES ($1, $2, $3, now() + interval '30 days', 'Bar', 10, 10000, $4)`,
    [id, orgA, `Check-in ${id}`, status],
  );
  return (await pool.query<Event>('SELECT * FROM events WHERE id = $1', [id])).rows[0];
}
// Ingresso gravado direto no banco, já no status desejado (o gateway é testado na F03).
async function newTicket(eventId: string, status: string) {
  const code = hex(4).toUpperCase();
  await pool.query(
    `INSERT INTO tickets (id, event_id, code, status, price_cents, buyer_email, gateway_outcome, gateway_due_at)
     VALUES ($1, $2, $3, $4, 10000, 'comprador@ex.com', 'approved', now())`,
    [`tkt_${hex(6)}`, eventId, code, status],
  );
  return code;
}
const post = (cookie: string, eventId: string, code: string) =>
  app.inject({ method: 'POST', url: `/organizador/eventos/${eventId}/checkin`, headers: { cookie, ...form({ code }).headers }, payload: form({ code }).payload });

test('checkinMessage: as cinco mensagens e a precedência da lista', () => {
  const pub = { id: 'e1', status: 'published' as const };
  const canc = { id: 'e1', status: 'cancelled' as const };
  const t = (status: 'pending' | 'confirmed' | 'refunded', checked = false, event_id = 'e1') =>
    ({ id: 't', event_id, status, checked_in_at: checked ? new Date() : null });
  assert.equal(checkinMessage(pub, null), 'Ingresso inválido para este evento');
  assert.equal(checkinMessage(canc, t('confirmed', false, 'e2')), 'Ingresso inválido para este evento');
  assert.equal(checkinMessage(canc, t('pending')), 'Evento cancelado');
  assert.equal(checkinMessage(canc, t('refunded', true)), 'Evento cancelado');
  assert.equal(checkinMessage(pub, t('pending')), 'Ingresso não confirmado');
  assert.equal(checkinMessage(pub, t('confirmed', true)), 'Ingresso já utilizado');
  assert.equal(checkinMessage(pub, t('confirmed')), 'Entrada liberada');
});

test('rota: confirmado libera e depois já utilizado; código com espaço e minúsculas; B recebe 404', async () => {
  const e = await newEvent();
  const code = await newTicket(e.id, 'confirmed');
  const first = await post(a, e.id, ` ${code.toLowerCase()} `);
  assert.equal(first.statusCode, 200);
  assert.match(first.body, /Entrada liberada/);
  assert.match((await post(a, e.id, code)).body, /Ingresso já utilizado/);
  assert.match((await post(a, e.id, 'ZZZZZZZZ')).body, /Ingresso inválido para este evento/);
  const other = await newTicket((await newEvent()).id, 'confirmed');
  assert.match((await post(a, e.id, other)).body, /Ingresso inválido para este evento/);
  const fromB = await post(b, e.id, code);
  assert.equal(fromB.statusCode, 404);
  assert.doesNotMatch(fromB.body, /Ingresso|Entrada|Check-in/);
  const row = (await pool.query('SELECT checked_in_at FROM tickets WHERE code = $1', [code])).rows[0];
  assert.ok(row.checked_in_at);
});

test('evento cancelado: aviso no lugar do campo e mensagem na rota', async () => {
  const e = await newEvent('cancelled');
  const code = await newTicket(e.id, 'refunded');
  const page = await app.inject({ method: 'GET', url: `/organizador/eventos/${e.id}`, headers: { cookie: a } });
  assert.match(page.body, /Evento cancelado/);
  assert.doesNotMatch(page.body, /name="code"/);
  assert.match((await post(a, e.id, code)).body, /Evento cancelado/);
});

test('concorrência: 10 check-ins simultâneos do mesmo código liberam uma única entrada', async () => {
  const e = await newEvent();
  const code = await newTicket(e.id, 'confirmed');
  const results = await Promise.all(Array.from({ length: 10 }, () => checkIn(pool, e, code)));
  assert.equal(results.filter((m) => m === 'Entrada liberada').length, 1);
  assert.equal(results.filter((m) => m === 'Ingresso já utilizado').length, 9);
});
