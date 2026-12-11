import { buildApp } from './app.ts';
import { createPool, migrate } from './db.ts';
import { rescheduleAllPending } from './gateway.ts';
import { seed } from './seed.ts';

const pool = createPool();
await migrate(pool);
await seed(pool);
await rescheduleAllPending(pool);
const app = await buildApp(pool);
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });
