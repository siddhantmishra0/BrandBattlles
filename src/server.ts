import pg from 'pg';
import { buildApp } from './app.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString: process.env.DATABASE_URL});
const app = buildApp(pool);
await app.listen({port: Number(process.env.PORT || 3000), host: '127.0.0.1'});
