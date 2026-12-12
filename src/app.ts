import Fastify from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'crypto';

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
    const voucherId = req.params.voucherId;
    const client: PoolClient = await pool.connect();
    try {
      await client.query('BEGIN');
      //1. Check if the voucher exists and is valid for redemption
      const voucherResult = await client.query('SELECT id,merchant_id,state, expires_at FROM vouchers WHERE id = $1 FOR UPDATE', [voucherId]);
      if(voucherResult.rowCount === 0 || voucherResult.rows[0].merchant_id !== merchantId) {
        await client.query('ROLLBACK'); 
        return reply.code(404).send({code: 'VOUCHER_NOT_FOUND'});
      }
      const voucher = voucherResult.rows[0];

      // 2. Check if the voucher is already redeemed or expired
      if(new Date(voucher.expires_at) < new Date()) {
        await client.query('ROLLBACK');
        return reply.code(409).send({code: 'VOUCHER_EXPIRED'});
      }

      // 3. Check if the idempotency key has already been used
      const receiptId = randomUUID();
      const redeemedAt = new Date().toISOString();

      try {
        await client.query(`INSERT INTO redemption_receipts (receipt_id, voucher_id, merchant_id, operation_key, redeemed_at)
          VALUES ($1, $2, $3, $4, $5)`,[receiptId, voucherId, merchantId, key, redeemedAt]);

        // 4. Update the voucher state to redeemed
        await client.query(`UPDATE vouchers SET state = 'REDEEMED' WHERE id = $1`, [voucherId]);

        await client.query('COMMIT');
        return reply.code(201).send({receiptId, voucherId, redeemedAt});
      } catch (err: any) {
        await client.query('ROLLBACK');

        // Handle unique constraint violation for idempotency key
        if (err.code === '23505') { // Unique violation error code in PostgreSQL
          const constraint = err.constraint;
          if(constraint === 'redemption_receipts_merchant_id_operation_key_key') {
            const existing = await client.query(`SELECT voucher_id,receipt_id, redeemed_at FROM redemption_receipts WHERE merchant_id = $1 AND operation_key = $2`, [merchantId, key]);
            if(existing.rowCount > 0) {
              const existingReceipt = existing.rows[0]
              if(existingReceipt.voucher_id === voucherId) {
                return reply.code(200).send({receiptId: existingReceipt.receipt_id, 
                  voucherId: existingReceipt.voucher_id, 
                  redeemedAt: existingReceipt.redeemed_at.toISOString()});
              } else {
                return reply.code(409).send({code: 'IDEMPOTENCY_CONFLICT'});
              }
            }
          } else if(constraint === 'redemption_receipts_voucher_id_key') {
            return reply.code(409).send({code: 'VOUCHER_ALREADY_USED'});
          }
      }
      throw err; // rethrow if it's not a handled error
    }
      
    } finally {
      client.release();
    }
  });
  return app;
}
