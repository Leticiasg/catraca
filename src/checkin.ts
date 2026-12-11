import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { getOwnEvent, type Event } from './events.ts';
import { esc, notFound } from './html.ts';
import { registerManagementBlock } from './management.ts';
import type { Ticket } from './sales.ts';

type CheckinTicket = Pick<Ticket, 'id' | 'event_id' | 'status' | 'checked_in_at'>;

// A primeira situação verdadeira da lista do PRD define a mensagem.
export function checkinMessage(event: Pick<Event, 'id' | 'status'>, ticket: CheckinTicket | null): string {
  if (!ticket || ticket.event_id !== event.id) return 'Ingresso inválido para este evento';
  if (event.status === 'cancelled') return 'Evento cancelado';
  if (ticket.status !== 'confirmed') return 'Ingresso não confirmado';
  if (ticket.checked_in_at) return 'Ingresso já utilizado';
  return 'Entrada liberada';
}

const findTicket = async (pool: pg.Pool, code: string) =>
  (await pool.query<CheckinTicket>('SELECT id, event_id, status, checked_in_at FROM tickets WHERE code = $1', [code])).rows[0] ?? null;

// Marca a entrada num único UPDATE condicional: entre dois check-ins simultâneos, só um muda a linha.
export async function checkIn(pool: pg.Pool, event: Event, rawCode: string): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  const ticket = await findTicket(pool, code);
  const message = checkinMessage(event, ticket);
  if (message !== 'Entrada liberada') return message;
  const { rowCount } = await pool.query(
    "UPDATE tickets SET checked_in_at = now() WHERE id = $1 AND checked_in_at IS NULL AND status = 'confirmed'",
    [ticket!.id],
  );
  return rowCount ? message : checkinMessage(event, await findTicket(pool, code));
}

// Mensagem do check-in desta requisição, lida pelo bloco ao renderizar a página de gestão.
const messages = new WeakMap<FastifyRequest, string>();

// Registrado no carregamento do módulo (uma vez por processo), como os ganchos da F03.
registerManagementBlock(async (event, req) => {
  const message = messages.get(req);
  const alert = message ? `<p role="alert">${esc(message)}</p>` : '';
  // Em evento cancelado o aviso fica no lugar do campo; um código de outro evento ainda mostra "inválido".
  if (event.status === 'cancelled') return `<h2>Check-in</h2>${message === 'Evento cancelado' ? '' : alert}<p>Evento cancelado</p>`;
  return `<h2>Check-in</h2>${alert}
    <form method="post" action="/organizador/eventos/${esc(event.id)}/checkin">
      <label>Código do ingresso <input name="code" autocomplete="off"></label>
      <button>Validar entrada</button>
    </form>`;
});

type ManagePage = (req: FastifyRequest, reply: FastifyReply, event: Event) => Promise<unknown>;

export function registerCheckin(app: FastifyInstance, pool: pg.Pool, managePage: ManagePage) {
  // A guarda de /organizador (F01) já garante organizador logado; evento de outro dono → 404 (F02).
  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/checkin', async (req, reply) => {
    const event = await getOwnEvent(pool, req.user!.id, req.params.id);
    if (!event) return notFound(reply, req.user);
    const code = ((req.body ?? {}) as Record<string, string | undefined>).code ?? '';
    messages.set(req, await checkIn(pool, event, code));
    return managePage(req, reply, event);
  });
}
