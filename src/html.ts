import type { FastifyReply } from 'fastify';
import type { User } from './auth.ts';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function layout(title: string, body: string, user: User | null): string {
  const nav = user
    ? `<span>${esc(user.name)}</span>
       ${user.role === 'organizer' ? '<a href="/organizador/eventos">Meus eventos</a>' : '<a href="/meus-ingressos">Meus ingressos</a>'}
       <form method="post" action="/sair" style="display:inline"><button>Sair</button></form>`
    : '<a href="/entrar">Entrar</a> <a href="/cadastro">Criar conta</a>';
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>${esc(title)} · Catraca</title></head>
<body>
<header><a href="/">Catraca</a> · ${nav}</header>
<main>${body}</main>
</body>
</html>`;
}

export function notFound(reply: FastifyReply, user: User | null) {
  return reply.code(404).type('text/html').send(layout('Página não encontrada', '<h1>Página não encontrada</h1>', user));
}

export function formatMoney(cents: number): string {
  return `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
