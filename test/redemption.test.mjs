import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildApp } from '../src/app.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL to a clean disposable fixture DB, or use Docker Compose.');
const endpoints = [];
const make = () => {
  const pool = new pg.Pool({ connectionString:url, connectionTimeoutMillis:3000 });
  const app = buildApp(pool);
  let closed = false;
  const entry = { pool, app, async close() { if (!closed) { closed = true; await app.close(); await pool.end(); } } };
  endpoints.push(entry); return entry;
};
const a = make(), b = make();
const post = (endpoint,id,key,terminal='terminal-a') => endpoint.app.inject({
  method:'POST', url:'/v1/vouchers/'+id+'/redeem',
  headers: { 'x-terminal':terminal, ...(key === undefined ? {} : { 'idempotency-key':key }) }
});
const expect = (res,status,code) => {
  assert.equal(res.statusCode,status,res.body);
  if (code) assert.deepEqual(res.json(),{code});
  return res.json();
};
const receipts = async voucher => Number((await b.pool.query(
  'SELECT count(*) AS n FROM redemption_receipts WHERE voucher_id=$1',[voucher])).rows[0].n);
const state = async voucher => (await b.pool.query('SELECT state FROM vouchers WHERE id=$1',[voucher])).rows[0].state;

before(async () => {
  const {rows} = await b.pool.query('SELECT count(*) AS n FROM redemption_receipts');
  assert.equal(Number(rows[0].n),0,'Use a freshly seeded disposable database.');
});
after(async () => { await Promise.all(endpoints.map(x=>x.close())); });

test('writes one receipt and persists the state, then replays after a fresh app and pool', async () => {
  const first = expect(await post(a,'v-a','first'),201);
  assert.equal(first.voucherId,'v-a');
  assert.equal(typeof first.receiptId,'string');
  assert.ok(first.receiptId && Number.isFinite(Date.parse(first.redeemedAt)));
  assert.equal(await state('v-a'),'REDEEMED');
  assert.equal(await receipts('v-a'),1);
  await a.close();
  const fresh = make();
  assert.deepEqual(expect(await post(fresh,'v-a','first'),200),first);
  expect(await post(fresh,'v-b','first'),409,'IDEMPOTENCY_CONFLICT');
  assert.equal(await receipts('v-b'),0);
  assert.equal(await state('v-b'),'ISSUED');
});
test('competing keys on separate app instances produce one redemption', async () => {
  const c = make();
  const results = await Promise.all([post(b,'v-race','race-1'),post(c,'v-race','race-2')]);
  assert.deepEqual(results.map(r=>r.statusCode).sort(),[201,409],results.map(r=>r.body).join(' | '));
  expect(results.find(r=>r.statusCode===409),409,'VOUCHER_ALREADY_USED');
  assert.equal(await receipts('v-race'),1);
  assert.equal(await state('v-race'),'REDEEMED');
});
test('simultaneous same-key requests return the same receipt and write once', async () => {
  const c = make();
  const results = await Promise.all([post(b,'v-retry','retry'),post(c,'v-retry','retry')]);
  assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,201],results.map(r=>r.body).join(' | '));
  assert.deepEqual(results[0].json(),results[1].json());
  assert.equal(await receipts('v-retry'),1);
});
test('ownership is private; validation and expiry do not create writes', async () => {
  expect(await post(b,'v-other','first'),404,'VOUCHER_NOT_FOUND');
  expect(await post(b,'missing','does-not-exist'),404,'VOUCHER_NOT_FOUND');
  expect(await post(b,'v-b','invalid','terminal-unknown'),401,'TERMINAL_UNAUTHORIZED');
  expect(await post(b,'v-b',undefined),400,'INVALID_IDEMPOTENCY_KEY');
  expect(await post(b,'v-expired','expired'),409,'VOUCHER_EXPIRED');
  assert.equal(await receipts('v-expired'),0);
  assert.equal(await state('v-expired'),'ISSUED');
  assert.equal(await receipts('v-other'),0);
  // The key is scoped to each merchant, not globally.
  expect(await post(b,'v-other','first','terminal-b'),201);
  assert.equal(await receipts('v-other'),1);
});
test('one key racing across different vouchers can commit only one of them', async () => {
  const c = make();
  const pair = await Promise.all([post(b,'v-key-a','cross-voucher'),post(c,'v-key-b','cross-voucher')]);
  assert.deepEqual(pair.map(r=>r.statusCode).sort(),[201,409],pair.map(r=>r.body).join(' | '));
  expect(pair.find(r=>r.statusCode===409),409,'IDEMPOTENCY_CONFLICT');
  assert.equal(await receipts('v-key-a')+await receipts('v-key-b'),1);
  const winner = pair.find(r=>r.statusCode===201).json().voucherId;
  assert.equal(await state(winner),'REDEEMED');
  assert.equal(await state(winner==='v-key-a'?'v-key-b':'v-key-a'),'ISSUED');
});
