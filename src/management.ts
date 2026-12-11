import type { FastifyRequest } from 'fastify';
import type { Event } from './events.ts';

// Ponto de composição da página de gestão: cada feature registra o seu bloco sem editar a rota da F02.
type Block = (event: Event, req: FastifyRequest) => Promise<string>;
const blocks: Block[] = [];

export function registerManagementBlock(block: Block) {
  blocks.push(block);
}

export async function renderManagementBlocks(event: Event, req: FastifyRequest): Promise<string> {
  return (await Promise.all(blocks.map((b) => b(event, req)))).join('\n');
}
