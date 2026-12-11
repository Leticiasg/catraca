import type pg from 'pg';
import { formatMoney } from './html.ts';
import { registerManagementBlock } from './management.ts';
import { availableSeats } from './sales.ts';

export type Dashboard = { confirmed: number; pending: number; checkins: number; seats: number; revenueCents: number; refunded: number };

// Números sempre calculados dos ingressos (vitrine e API na mesma tabela), sem cache.
export async function dashboard(pool: pg.Pool, eventId: string): Promise<Dashboard> {
  const { rows } = await pool.query<Omit<Dashboard, 'seats'>>(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
            count(*) FILTER (WHERE status = 'pending')::int AS pending,
            count(*) FILTER (WHERE status = 'confirmed' AND checked_in_at IS NOT NULL)::int AS checkins,
            count(*) FILTER (WHERE status = 'refunded')::int AS refunded,
            coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::int AS "revenueCents"
     FROM tickets WHERE event_id = $1`,
    [eventId],
  );
  return { ...rows[0], seats: await availableSeats(pool, eventId) };
}

// shortcut: o bloco usa o pool do último buildApp; serve enquanto houver um pool por processo.
let blockPool: pg.Pool | null = null;

export function registerDashboard(pool: pg.Pool) {
  blockPool = pool;
}

// Registrado uma vez, no carregamento do módulo; a gestão (F02) já responde 404 a quem não é o dono.
registerManagementBlock(async (event) => {
  if (!blockPool) return '';
  const d = await dashboard(blockPool, event.id);
  return `<h2>Painel</h2>
    <ul>
      <li>Confirmados: ${d.confirmed}</li>
      <li>Pendentes: ${d.pending}</li>
      <li>Check-ins: ${d.checkins}</li>
      <li>Vagas disponíveis: ${d.seats}</li>
      <li>Receita: ${formatMoney(d.revenueCents)}</li>
      <li>Estornados: ${d.refunded}</li>
    </ul>`;
});
