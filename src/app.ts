import Fastify from 'fastify';
import type { Pool } from 'pg';

const terminals: Record<string,string> = {'terminal-a':'shop-a','terminal-b':'shop-b'};

export function buildApp(pool: Pool) {
  const app = Fastify({ logger: false });
  app.post<{Params:{voucherId:string}}>('/v1/vouchers/:voucherId/redeem', async (req, reply) => {
    const token = req.headers['x-terminal'];
    const merchantId = typeof token === 'string' && Object.hasOwn(terminals, token) ? terminals[token] : null;
    if (!merchantId) return reply.code(401).send({ code: 'TERMINAL_UNAUTHORIZED' });
    const raw = req.headers['idempotency-key'];
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!key || key.length > 128) return reply.code(400).send({code: 'INVALID_IDEMPOTENCY_KEY'});
    // TODO: implement durable redemption and stable replay using pool, merchantId, key and req.params.voucherId.
    void pool;
    return reply.code(501).send({code: 'NOT_IMPLEMENTED'});
  });
  return app;
}
