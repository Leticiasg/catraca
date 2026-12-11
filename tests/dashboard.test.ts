import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { dashboard } from '../src/dashboard.ts';
import { createPool, migrate } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { login } from './helpers.ts';

const pool = createPool();
let app: FastifyInstance;
let a: string;
let orgA: string;
let participant: string;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
  a = await login(app, 'org.a@catraca.test');
  orgA = (await pool.query("SELECT id FROM users WHERE email = 'org.a@catraca.test'")).rows[0].id;
  participant = (await pool.query("SELECT id FROM users WHERE email = 'participante@catraca.test'")).rows[0].id;
});
after(async () => {
  await app.close();
  await pool.end();
});

const hex = () => randomBytes(4).toString('hex');
async function newEvent(capacity: number, status = 'published') {
  const id = `evt_${hex()}`;
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     VALUES ($1, $2, $3, now() + interval '30 days', 'Bar', $4, 10000, $5)`,
    [id, orgA, `Painel ${id}`, capacity, status],
  );
  return id;
}
// Ingresso gravado direto no estado desejado, sem passar pelo gateway.
async function ticket(eventId: string, status: string, priceCents: number, opts: { checkedIn?: boolean; api?: boolean } = {}) {
  await pool.query(
    `INSERT INTO tickets (id, event_id, code, status, price_cents, buyer_user_id, buyer_email, gateway_outcome, gateway_due_at, checked_in_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'x@ex.com', 'approved', now(), $7)`,
    [`tkt_${hex()}`, eventId, hex().toUpperCase(), status, priceCents, opts.api ? null : participant, opts.checkedIn ? new Date() : null],
  );
}

test('agregados: todos os status, preços diferentes, check-in e compra pela API', async () => {
  const id = await newEvent(10);
  await ticket(id, 'confirmed', 10000);
  await ticket(id, 'confirmed', 10000, { api: true, checkedIn: true });
  await ticket(id, 'confirmed', 15000, { api: true });
  await ticket(id, 'pending', 15000);
  await ticket(id, 'declined', 15000);
  await ticket(id, 'refunded', 10000);
  await ticket(id, 'cancelled', 10000);
  assert.deepEqual(await dashboard(pool, id), { confirmed: 3, pending: 1, checkins: 1, refunded: 1, revenueCents: 35000, seats: 6 });
});

test('evento cancelado: vagas 0, estornado fora da receita', async () => {
  const id = await newEvent(5, 'cancelled');
  await ticket(id, 'refunded', 10000);
  await ticket(id, 'cancelled', 10000);
  assert.deepEqual(await dashboard(pool, id), { confirmed: 0, pending: 0, checkins: 0, refunded: 1, revenueCents: 0, seats: 0 });
});

test('a gestão mostra o painel ao dono e não mostra a outro organizador', async () => {
  const id = await newEvent(3);
  await ticket(id, 'confirmed', 10000);
  const own = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: a } });
  for (const line of ['Confirmados: 1', 'Pendentes: 0', 'Check-ins: 0', 'Vagas disponíveis: 2', 'Receita: R$ 100,00', 'Estornados: 0']) {
    assert.match(own.body, new RegExp(line.replace('$', '\\$')));
  }
  const b = await login(app, 'org.b@catraca.test');
  const other = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: b } });
  assert.equal(other.statusCode, 404);
  assert.doesNotMatch(other.body, /Confirmados|Receita/);
});
