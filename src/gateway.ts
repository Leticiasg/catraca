import type pg from 'pg';

export type GatewayOutcome = 'approved' | 'declined';
type Pending = { id: string; gateway_outcome: GatewayOutcome; gateway_due_at: Date };

const between = (min: number, max: number) => min + Math.random() * (max - min);

// Tabela do PRD pelo final do cartão. Respostas rápidas entre 2 e 4,5 s para a confirmação caber nos 5 s.
export function drawGateway(card: string): { outcome: GatewayOutcome; delayMs: number } {
  const factor = Number(process.env.GATEWAY_DELAY_FACTOR ?? 1);
  const end = card.slice(-4);
  const outcome: GatewayOutcome = end === '0001' || end === '0003' ? 'approved' : 'declined';
  const seconds = end === '0003' || end === '0004' ? between(30, 40) : between(2, 4.5);
  return { outcome, delayMs: seconds * 1000 * factor };
}

export function scheduleGateway(pool: pg.Pool, ticket: Pending) {
  const wait = Math.max(0, new Date(ticket.gateway_due_at).getTime() - Date.now());
  setTimeout(() => {
    // Só mexe em ingresso pendente: uma resposta que chega depois do cancelamento não muda nada.
    pool
      .query("UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'", [
        ticket.id,
        ticket.gateway_outcome === 'approved' ? 'confirmed' : 'declined',
      ])
      .catch((e) => console.error('gateway: falha ao aplicar resposta', ticket.id, e.message));
  }, wait).unref();
}

export async function rescheduleAllPending(pool: pg.Pool) {
  const { rows } = await pool.query<Pending>("SELECT id, gateway_outcome, gateway_due_at FROM tickets WHERE status = 'pending'");
  for (const t of rows) scheduleGateway(pool, t);
  return rows.length;
}
