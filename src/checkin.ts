import type pg from 'pg';
import type { Event } from './events.ts';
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
