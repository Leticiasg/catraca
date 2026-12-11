import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../src/app.ts';
import { createPool, migrate } from '../src/db.ts';
import { availableSeats, purchase } from '../src/sales.ts';
import { seed } from '../src/seed.ts';
import { eventForm, form, login } from './helpers.ts';

// Gateway 100x mais rápido: 20 a 45 ms nas respostas rápidas, 300 a 400 ms nas lentas.
process.env.GATEWAY_DELAY_FACTOR = '0.01';

const pool = createPool();
let app: FastifyInstance;
let a: string;
let p: string;
let orgA: string;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
  a = await login(app, 'org.a@catraca.test');
  p = await login(app, 'participante@catraca.test');
  orgA = (await pool.query("SELECT id FROM users WHERE email = 'org.a@catraca.test'")).rows[0].id;
});
after(async () => {
  await new Promise((r) => setTimeout(r, 500)); // deixa os timers do gateway terminarem antes de fechar o pool
  await app.close();
  await pool.end();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function newEvent(capacity: number, priceCents = 10000) {
  const id = `evt_${randomBytes(4).toString('hex')}`;
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     VALUES ($1, $2, $3, now() + interval '30 days', 'Bar', $4, $5, 'published')`,
    [id, orgA, `Teste ${id}`, capacity, priceCents],
  );
  return id;
}
const buy = (eventId: string, card: string, db = pool) =>
  purchase(db, { eventId, buyerEmail: 'comprador@ex.com', buyerUserId: null, cardNumber: card });
const ticketStatus = async (id: string) => (await pool.query('SELECT status FROM tickets WHERE id = $1', [id])).rows[0].status;
async function waitStatus(id: string, expected: string, timeoutMs = 2000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if ((await ticketStatus(id)) === expected) return;
    await sleep(20);
  }
  assert.equal(await ticketStatus(id), expected);
}
const ok = (r: Awaited<ReturnType<typeof purchase>>) => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.ticket;
};

test('concorrência: 30 compras simultâneas em lotação 5 vendem exatamente 5, em 3 eventos', async () => {
  const wide = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 30 });
  try {
    for (let round = 0; round < 3; round++) {
      const id = await newEvent(5);
      const results = await Promise.all(Array.from({ length: 30 }, () => buy(id, '4000000000000001', wide)));
      assert.equal(results.filter((r) => r.ok).length, 5);
      assert.equal(results.filter((r) => !r.ok && r.error === 'sold_out').length, 25);
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
      assert.equal(rows[0].n, 5);
    }
  } finally {
    await sleep(100);
    await wide.end();
  }
});

test('gateway: 0001 confirma; 0002 recusa e libera a vaga; código de 8 caracteres', async () => {
  const id = await newEvent(1);
  const t1 = ok(await buy(id, '4000000000000002'));
  assert.match(t1.code, /^[A-Z0-9]{8}$/);
  assert.equal(t1.status, 'pending');
  assert.equal(await availableSeats(pool, id), 0);
  await waitStatus(t1.id, 'declined');
  assert.equal(await availableSeats(pool, id), 1);
  const t2 = ok(await buy(id, '4000000000000001'));
  await waitStatus(t2.id, 'confirmed');
});

test('cancelamento: confirmado vira estornado, pendente vira cancelado e a resposta tardia não muda nada', async () => {
  const id = await newEvent(5);
  const confirmed = ok(await buy(id, '4000000000000001'));
  await waitStatus(confirmed.id, 'confirmed');
  const late = ok(await buy(id, '4000000000000003'));
  const res = await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/cancelar`, headers: { cookie: a } });
  assert.equal(res.statusCode, 303);
  assert.equal(await ticketStatus(confirmed.id), 'refunded');
  assert.equal(await ticketStatus(late.id), 'cancelled');
  await sleep(450); // passa do tempo do gateway (300 a 400 ms com o fator dos testes)
  assert.equal(await ticketStatus(late.id), 'cancelled');
  assert.equal(await availableSeats(pool, id), 0);
  assert.deepEqual(await buy(id, '4000000000000001'), { ok: false, error: 'event_not_available' });
});

test('preço gravado na compra e lotação contra vagas ocupadas na edição', async () => {
  const id = await newEvent(2);
  ok(await buy(id, '4000000000000003'));
  const edit = (o: Record<string, string>) => {
    const f = eventForm({ name: `Teste ${id}`, ...o });
    return app.inject({ method: 'POST', url: `/organizador/eventos/${id}`, headers: { cookie: a, ...f.headers }, payload: f.payload });
  };
  assert.equal((await edit({ capacity: '2', price: '150,00' })).statusCode, 303);
  ok(await buy(id, '4000000000000003'));
  const { rows } = await pool.query('SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at', [id]);
  assert.deepEqual(rows.map((r) => r.price_cents), [10000, 15000]);
  const tooSmall = await edit({ capacity: '1', price: '150,00' });
  assert.equal(tooSmall.statusCode, 422);
  assert.match(tooSmall.body, /Lotação menor que as vagas ocupadas/);
  assert.equal((await edit({ capacity: '3', price: '150,00' })).statusCode, 303);
});

test('cartão sem 16 dígitos é rejeitado antes de criar ingresso', async () => {
  const id = await newEvent(5);
  assert.deepEqual(await buy(id, '400000000000001'), { ok: false, error: 'invalid_card' });
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
  assert.equal(rows[0].n, 0);
});

test('rotas: vitrine, compra pelo participante, esgotado, visitante e organizador', async () => {
  const id = await newEvent(1);
  const name = `Teste ${id}`;
  const comprar = (cookie: string | undefined, card: string) =>
    app.inject({ method: 'POST', url: `/eventos/${id}/comprar`, headers: cookie ? { cookie, ...form({}).headers } : form({}).headers, payload: form({ cardNumber: card }).payload });
  assert.match((await app.inject({ method: 'GET', url: '/' })).body, new RegExp(name));
  const visitor = await comprar(undefined, '4000000000000001');
  assert.equal(visitor.statusCode, 303);
  assert.equal(visitor.headers.location, '/entrar');
  assert.equal((await comprar(a, '4000000000000001')).statusCode, 404);
  const bad = await comprar(p, '123');
  assert.equal(bad.statusCode, 422);
  assert.match(bad.body, /Cartão precisa ter 16 dígitos/);
  const good = await comprar(p, '4000000000000003'); // aprova depois: a vaga segue ocupada
  assert.equal(good.statusCode, 303);
  assert.equal(good.headers.location, '/meus-ingressos');
  const mine = await app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie: p } });
  assert.match(mine.body, new RegExp(`${name}</td><td>pendente`));
  const soldOut = await comprar(p, '4000000000000001');
  assert.equal(soldOut.statusCode, 409);
  assert.match(soldOut.body, /Ingressos esgotados/);
  const home = await app.inject({ method: 'GET', url: '/', headers: { cookie: p } });
  assert.match(home.body, new RegExp(`${name}</h2>[\\s\\S]*?Ingressos esgotados`));
  assert.equal((await app.inject({ method: 'GET', url: '/meus-ingressos' })).headers.location, '/entrar');
});
