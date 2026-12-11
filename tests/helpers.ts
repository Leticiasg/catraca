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

const pad = (n: number) => String(n).padStart(2, '0');
// Data para o campo datetime-local, deslocada em dias a partir de agora.
export function localDate(daysFromNow: number) {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T21:00`;
}

export const eventForm = (overrides: Record<string, string> = {}) =>
  form({ name: 'Show', startsAt: localDate(30), venue: 'Bar', capacity: '2', price: '100,00', ...overrides });

export async function createEvent(app: FastifyInstance, cookie: string, overrides: Record<string, string> = {}) {
  const res = await app.inject({ method: 'POST', url: '/organizador/eventos', headers: { cookie, ...eventForm(overrides).headers }, payload: eventForm(overrides).payload });
  if (res.statusCode !== 303) throw new Error(`criação falhou: ${res.statusCode}`);
  return String(res.headers.location).split('/').pop()!;
}
