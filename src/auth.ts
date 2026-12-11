import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type pg from 'pg';
import { esc, layout, notFound } from './html.ts';
import { hashPassword, verifyPassword } from './password.ts';

export type User = { id: string; name: string; email: string; role: 'organizer' | 'participant' };

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

const COOKIE = 'catraca_session';
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Form = Record<string, string | undefined>;

// Precisa rodar depois do plugin de cookie: buildApp registra o cookie com await antes de chamar esta função.
export function registerAuth(app: FastifyInstance, pool: pg.Pool) {
  app.decorateRequest('user', null);

  app.addHook('onRequest', async (req, reply) => {
    req.user = null;
    const sid = req.cookies[COOKIE];
    if (sid) {
      const { rows } = await pool.query<User>(
        'SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1',
        [sid],
      );
      req.user = rows[0] ?? null;
    }
    if (/^\/organizador(\/|\?|$)/.test(req.url)) {
      if (!req.user) return reply.redirect('/entrar', 303);
      if (req.user.role !== 'organizer') return notFound(reply, req.user);
    }
  });

  async function startSession(reply: FastifyReply, userId: string) {
    const sid = randomBytes(32).toString('hex');
    await pool.query('INSERT INTO sessions (id, user_id) VALUES ($1, $2)', [sid, userId]);
    reply.setCookie(COOKIE, sid, { path: '/', httpOnly: true, sameSite: 'lax' });
  }

  const signupForm = (f: Form = {}, error = '') => `
    <h1>Criar conta</h1>
    ${error ? `<p role="alert">${esc(error)}</p>` : ''}
    <form method="post" action="/cadastro">
      <label>Nome <input name="name" value="${esc(f.name)}"></label>
      <label>E-mail <input name="email" type="email" value="${esc(f.email)}"></label>
      <label>Senha <input name="password" type="password"></label>
      <button>Criar conta</button>
    </form>`;

  const loginForm = (f: Form = {}, error = '') => `
    <h1>Entrar</h1>
    ${error ? `<p role="alert">${esc(error)}</p>` : ''}
    <form method="post" action="/entrar">
      <label>E-mail <input name="email" type="email" value="${esc(f.email)}"></label>
      <label>Senha <input name="password" type="password"></label>
      <button>Entrar</button>
    </form>`;

  app.get('/cadastro', async (req, reply) => reply.type('text/html').send(layout('Criar conta', signupForm(), req.user)));

  app.post('/cadastro', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const name = f.name?.trim() ?? '';
    const email = f.email?.trim().toLowerCase() ?? '';
    const password = f.password ?? '';
    const fail = (msg: string) => reply.code(422).type('text/html').send(layout('Criar conta', signupForm(f, msg), req.user));
    if (!name || !email || !password) return fail('Preencha todos os campos');
    if (!EMAIL.test(email)) return fail('E-mail inválido');
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [`usr_${randomBytes(6).toString('hex')}`, name, email, hashPassword(password)],
    );
    if (!rows[0]) return fail('E-mail já cadastrado');
    await startSession(reply, rows[0].id);
    return reply.redirect('/', 303);
  });

  app.get('/entrar', async (req, reply) => reply.type('text/html').send(layout('Entrar', loginForm(), req.user)));

  app.post('/entrar', async (req, reply) => {
    const f = (req.body ?? {}) as Form;
    const { rows } = await pool.query<{ id: string; role: string; password_hash: string }>(
      'SELECT id, role, password_hash FROM users WHERE email = $1',
      [f.email?.trim().toLowerCase() ?? ''],
    );
    const u = rows[0];
    if (!u || !verifyPassword(f.password ?? '', u.password_hash)) {
      return reply.code(401).type('text/html').send(layout('Entrar', loginForm(f, 'E-mail ou senha inválidos'), req.user));
    }
    await startSession(reply, u.id);
    return reply.redirect(u.role === 'organizer' ? '/organizador/eventos' : '/', 303);
  });

  app.post('/sair', async (req, reply) => {
    const sid = req.cookies[COOKIE];
    if (sid) await pool.query('DELETE FROM sessions WHERE id = $1', [sid]);
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.redirect('/', 303);
  });
}
