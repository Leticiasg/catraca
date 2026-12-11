import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { createPool, migrate } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { form, login, uniqueEmail } from './helpers.ts';

const pool = createPool();
let app: FastifyInstance;
before(async () => {
  await migrate(pool);
  await seed(pool);
  app = await buildApp(pool);
});
after(async () => {
  await app.close();
  await pool.end();
});

test('cadastro cria participante com sessão, e e-mail duplicado ou inválido dá 422', async () => {
  const email = uniqueEmail('ana');
  const res = await app.inject({ method: 'POST', url: '/cadastro', ...form({ name: 'Ana', email, password: 'x1' }) });
  assert.equal(res.statusCode, 303);
  assert.equal(res.headers.location, '/');
  const sid = res.cookies.find((c) => c.name === 'catraca_session');
  assert.ok(sid);
  const home = await app.inject({ method: 'GET', url: '/', headers: { cookie: `catraca_session=${sid.value}` } });
  assert.match(home.body, /Ana/);
  const { rows } = await pool.query('SELECT role FROM users WHERE email = $1', [email]);
  assert.equal(rows[0].role, 'participant');

  const dup = await app.inject({ method: 'POST', url: '/cadastro', ...form({ name: 'Ana', email, password: 'x1' }) });
  assert.equal(dup.statusCode, 422);
  assert.match(dup.body, /E-mail já cadastrado/);
  const bad = await app.inject({ method: 'POST', url: '/cadastro', ...form({ name: 'Ana', email: 'abc', password: 'x1' }) });
  assert.equal(bad.statusCode, 422);
  assert.match(bad.body, /E-mail inválido/);
  const empty = await app.inject({ method: 'POST', url: '/cadastro', ...form({ name: '', email: uniqueEmail('x'), password: 'x1' }) });
  assert.equal(empty.statusCode, 422);
  assert.match(empty.body, /Preencha todos os campos/);
});

test('entrar: senha errada dá 401; contas da seed entram e organizador vai para a área', async () => {
  const wrong = await app.inject({ method: 'POST', url: '/entrar', ...form({ email: 'org.a@catraca.test', password: 'errada' }) });
  assert.equal(wrong.statusCode, 401);
  assert.match(wrong.body, /E-mail ou senha inválidos/);
  for (const [email, to] of [
    ['org.a@catraca.test', '/organizador/eventos'],
    ['org.b@catraca.test', '/organizador/eventos'],
    ['participante@catraca.test', '/'],
  ]) {
    const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email, password: 'catraca123' }) });
    assert.equal(res.statusCode, 303, email);
    assert.equal(res.headers.location, to, email);
  }
});

test('guarda da área de organizador: visitante vai para /entrar, participante recebe 404, organizador entra', async () => {
  const visitor = await app.inject({ method: 'GET', url: '/organizador/eventos' });
  assert.equal(visitor.statusCode, 303);
  assert.equal(visitor.headers.location, '/entrar');
  const p = await login(app, 'participante@catraca.test');
  const asParticipant = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie: p } });
  assert.equal(asParticipant.statusCode, 404);
  const unknown = await app.inject({ method: 'GET', url: '/organizador/qualquer', headers: { cookie: p } });
  assert.equal(unknown.statusCode, 404);
  const a = await login(app, 'org.a@catraca.test');
  const asOrganizer = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie: a } });
  assert.equal(asOrganizer.statusCode, 200);
});

test('sair apaga a sessão', async () => {
  const c = await login(app, 'participante@catraca.test');
  const out = await app.inject({ method: 'POST', url: '/sair', headers: { cookie: c } });
  assert.equal(out.statusCode, 303);
  const { rowCount } = await pool.query('SELECT 1 FROM sessions WHERE id = $1', [c.split('=')[1]]);
  assert.equal(rowCount, 0);
  const home = await app.inject({ method: 'GET', url: '/', headers: { cookie: c } });
  assert.doesNotMatch(home.body, /Participante Seed/);
});
