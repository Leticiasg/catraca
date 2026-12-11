import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { createPool, migrate } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { createEvent, eventForm, localDate, login } from './helpers.ts';

const pool = createPool();
let app: FastifyInstance;
let a: string;
let b: string;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
  a = await login(app, 'org.a@catraca.test');
  b = await login(app, 'org.b@catraca.test');
});
after(async () => {
  await app.close();
  await pool.end();
});

const post = (url: string, cookie: string, overrides: Record<string, string> = {}) => {
  const f = eventForm(overrides);
  return app.inject({ method: 'POST', url, headers: { cookie, ...f.headers }, payload: f.payload });
};
const status = async (id: string) => (await pool.query('SELECT status FROM events WHERE id = $1', [id])).rows[0].status;

test('criação válida nasce rascunho, com preço em centavos', async () => {
  const id = await createEvent(app, a, { price: '100,50' });
  assert.match(id, /^evt_/);
  const { rows } = await pool.query('SELECT status, price_cents, capacity FROM events WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { status: 'draft', price_cents: 10050, capacity: 2 });
  const page = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: a } });
  assert.match(page.body, /Rascunho/);
});

test('validações de criação e edição dão 422 com a mensagem', async () => {
  const cases: Array<[Record<string, string>, RegExp]> = [
    [{ startsAt: localDate(-1) }, /Data de início precisa estar no futuro/],
    [{ capacity: '0' }, /Lotação precisa ser um inteiro maior ou igual a 1/],
    [{ capacity: '1.5' }, /Lotação precisa ser um inteiro maior ou igual a 1/],
    [{ price: '0' }, /Preço precisa ser maior que zero/],
    [{ name: '' }, /Preencha todos os campos/],
  ];
  for (const [o, msg] of cases) {
    const res = await post('/organizador/eventos', a, o);
    assert.equal(res.statusCode, 422, JSON.stringify(o));
    assert.match(res.body, msg);
  }
  const id = await createEvent(app, a);
  const edit = await post(`/organizador/eventos/${id}`, a, { startsAt: localDate(-1) });
  assert.equal(edit.statusCode, 422);
  assert.match(edit.body, /Data de início precisa estar no futuro/);
});

test('publicar, mudar preço, cancelar; cancelado não edita nem republica', async () => {
  const id = await createEvent(app, a);
  assert.equal((await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } })).statusCode, 303);
  assert.equal(await status(id), 'published');
  assert.equal((await post(`/organizador/eventos/${id}`, a, { price: '150,00' })).statusCode, 303);
  assert.equal((await pool.query('SELECT price_cents FROM events WHERE id = $1', [id])).rows[0].price_cents, 15000);
  assert.equal((await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/cancelar`, headers: { cookie: a } })).statusCode, 303);
  assert.equal(await status(id), 'cancelled');
  assert.equal((await post(`/organizador/eventos/${id}`, a, { name: 'Outro' })).statusCode, 409);
  assert.equal((await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: a } })).statusCode, 409);
  assert.equal(await status(id), 'cancelled');
  const page = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: a } });
  assert.doesNotMatch(page.body, /name="startsAt"/);
  assert.doesNotMatch(page.body, /\/publicar"/);
});

test('rascunho não pode ser cancelado', async () => {
  const id = await createEvent(app, a);
  assert.equal((await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/cancelar`, headers: { cookie: a } })).statusCode, 409);
  assert.equal(await status(id), 'draft');
});

test('isolamento: B não vê nem opera o evento de A', async () => {
  const id = await createEvent(app, a, { name: 'Segredo de A' });
  const list = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie: b } });
  assert.doesNotMatch(list.body, /Segredo de A/);
  const page = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: b } });
  assert.equal(page.statusCode, 404);
  assert.doesNotMatch(page.body, /Segredo de A/);
  for (const action of ['', '/publicar', '/cancelar']) {
    const res = await post(`/organizador/eventos/${id}${action}`, b);
    assert.equal(res.statusCode, 404, action);
  }
  assert.equal(await status(id), 'draft');
});
