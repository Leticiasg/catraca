import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { hashPassword } from './password.ts';

// Contas de teste locais; documentadas no AGENTS.md e no README.
export const seedUsers = [
  { name: 'Organizadora A', email: 'org.a@catraca.test', password: 'catraca123', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.test', password: 'catraca123', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.test', password: 'catraca123', role: 'participant' },
] as const;

// Idempotente: pode rodar a cada subida sem duplicar nem falhar.
export async function seed(pool: pg.Pool): Promise<void> {
  for (const u of seedUsers) {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [`usr_${randomBytes(6).toString('hex')}`, u.name, u.email, hashPassword(u.password), u.role],
    );
  }
}
