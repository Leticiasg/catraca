import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { createPool, migrate } from '../src/db.ts';
import { seed, seedUsers } from '../src/seed.ts';

const pool = createPool();
after(() => pool.end());

test('schema e seed rodam duas vezes sem erro e sem duplicar contas', async () => {
  await migrate(pool);
  await seed(pool);
  await migrate(pool);
  await seed(pool);
  const emails = seedUsers.map((u) => u.email);
  const { rows } = await pool.query('SELECT email, role FROM users WHERE email = ANY($1) ORDER BY email', [emails]);
  assert.deepEqual(
    rows,
    seedUsers.map(({ email, role }) => ({ email, role })).sort((a, b) => a.email.localeCompare(b.email)),
  );
});

test('/health responde 200 com o banco no ar', async () => {
  const app = await buildApp(pool);
  const res = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok' });
  await app.close();
});
