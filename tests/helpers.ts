import type { FastifyInstance } from 'fastify';

export const form = (data: Record<string, string>) => ({
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  payload: new URLSearchParams(data).toString(),
});

// Devolve o cabeçalho Cookie com a sessão criada pelo login.
export async function login(app: FastifyInstance, email: string, password = 'catraca123') {
  const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email, password }) });
  const c = res.cookies.find((x) => x.name === 'catraca_session');
  if (!c) throw new Error(`login falhou para ${email}: ${res.statusCode}`);
  return `catraca_session=${c.value}`;
}

export const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@ex.com`;
