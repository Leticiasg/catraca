import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { createPool, migrate } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { login } from './helpers.ts';

process.env.GATEWAY_DELAY_FACTOR = '0.01';
const KEY = process.env.PARTNER_API_KEY ?? 'catraca-parceiro-teste';
process.env.PARTNER_API_KEY = KEY;

const pool = createPool();
let app: FastifyInstance;
let base: string;
let a: string;
let orgA: string;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
  base = await app.listen({ port: 0, host: '127.0.0.1' });
  a = await login(app, 'org.a@catraca.test');
  orgA = (await pool.query("SELECT id FROM users WHERE email = 'org.a@catraca.test'")).rows[0].id;
});
after(async () => {
  await new Promise((r) => setTimeout(r, 500)); // deixa os timers do gateway terminarem antes de fechar o pool
  await app.close();
  await pool.end();
});

async function newEvent(capacity: number, status = 'published') {
  const id = `evt_${randomBytes(4).toString('hex')}`;
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     VALUES ($1, $2, $3, now() + interval '30 days', 'Bar', $4, 10000, $5)`,
    [id, orgA, `Teste ${id}`, capacity, status],
  );
  return id;
}

async function call(method: string, path: string, opts: { key?: string | null; body?: string } = {}) {
  const headers: Record<string, string> = {};
  if (opts.key !== null) headers['x-api-key'] = opts.key ?? KEY;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}/api/partner${path}`, { method, headers, body: opts.body });
  return { status: res.status, json: await res.json() };
}
const valid = JSON.stringify({ buyerEmail: 'parceiro@ex.com', cardNumber: '4000000000000001' });
const buy = (eventId: string, body = valid, key?: string | null) => call('POST', `/events/${eventId}/purchases`, { body, key });

test('401 nas três rotas sem chave e com chave errada', async () => {
  const id = await newEvent(2);
  for (const key of [null, 'errada']) {
    for (const r of [await call('GET', '/events', { key }), await buy(id, valid, key), await call('GET', '/tickets/tkt_x', { key })]) {
      assert.equal(r.status, 401);
      assert.deepEqual(r.json, { error: 'unauthorized' });
    }
  }
  // chave vem antes do corpo inválido
  assert.equal((await buy(id, '{', 'errada')).status, 401);
});

test('422 para cada corpo inválido, inclusive antes do 404', async () => {
  const id = await newEvent(2);
  const bodies = [
    '{',
    '',
    JSON.stringify({ cardNumber: '4000000000000001' }),
    JSON.stringify({ buyerEmail: 'abc', cardNumber: '4000000000000001' }),
    JSON.stringify({ buyerEmail: 'x@ex.com', cardNumber: '123' }),
    JSON.stringify({ buyerEmail: 'x@ex.com' }),
    '[]',
  ];
  for (const body of bodies) {
    const r = await buy(id, body);
    assert.equal(r.status, 422, body);
    assert.deepEqual(r.json, { error: 'invalid_request' });
  }
  assert.equal((await buy('evt_inexistente', '{')).status, 422);
});

test('404 event_not_available em inexistente, rascunho e cancelado; 409 sold_out lotado', async () => {
  for (const id of ['evt_inexistente', await newEvent(2, 'draft'), await newEvent(2, 'cancelled')]) {
    const r = await buy(id);
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'event_not_available' });
  }
  const id = await newEvent(1);
  assert.equal((await buy(id)).status, 202);
  const r = await buy(id);
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, { error: 'sold_out' });
});

test('formato de GET events e GET tickets', async () => {
  const draft = await newEvent(2, 'draft');
  const id = await newEvent(2);
  const list = (await call('GET', '/events')).json as Record<string, unknown>[];
  assert.ok(!list.some((e) => e.id === draft));
  const e = list.find((x) => x.id === id)!;
  assert.deepEqual(Object.keys(e).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
  assert.equal(e.availableSeats, 2);
  assert.equal(e.priceCents, 10000);
  assert.equal(new Date(String(e.startsAt)).toISOString(), e.startsAt);

  const p = await buy(id);
  assert.equal(p.status, 202);
  assert.deepEqual(Object.keys(p.json).sort(), ['code', 'status', 'ticketId']);
  assert.equal(p.json.status, 'pending');
  assert.match(p.json.code, /^[A-Z0-9]{8}$/);

  const t = await call('GET', `/tickets/${p.json.ticketId}`);
  assert.equal(t.status, 200);
  assert.deepEqual(t.json, { ticketId: p.json.ticketId, code: p.json.code, eventId: id, status: 'pending', checkedIn: false });
  const after = (await call('GET', '/events')).json.find((x: { id: string }) => x.id === id);
  assert.equal(after.availableSeats, 1);

  const missing = await call('GET', '/tickets/tkt_inexistente');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.json, { error: 'ticket_not_found' });
});

test('cancelar pela F02 tira o evento da listagem e da compra', async () => {
  const id = await newEvent(2);
  const res = await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/cancelar`, headers: { cookie: a } });
  assert.ok(res.statusCode < 400, String(res.statusCode));
  assert.ok(!(await call('GET', '/events')).json.some((x: { id: string }) => x.id === id));
  assert.equal((await buy(id)).status, 404);
});

test('rajada: 30 compras HTTP simultâneas em lotação 5 → 5 × 202 e 25 × 409, em 2 eventos', async () => {
  for (let round = 0; round < 2; round++) {
    const id = await newEvent(5);
    const codes = (await Promise.all(Array.from({ length: 30 }, () => buy(id)))).map((r) => r.status);
    assert.equal(codes.filter((c) => c === 202).length, 5);
    assert.equal(codes.filter((c) => c === 409).length, 25);
  }
});
