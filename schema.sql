CREATE TABLE vouchers (
  id text PRIMARY KEY,
  merchant_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('ISSUED', 'REDEEMED')),
  expires_at timestamptz NOT NULL
);
CREATE TABLE redemption_receipts (
  receipt_id uuid PRIMARY KEY,
  voucher_id text NOT NULL REFERENCES vouchers(id),
  merchant_id text NOT NULL,
  operation_key text NOT NULL,
  redeemed_at timestamptz NOT NULL,
  unique (merchant_id, operation_key),
  unique (voucher_id)
);
-- Synthetic fixtures. You may add DB constraints/indexes. Do not change fixture meaning.
INSERT INTO vouchers (id, merchant_id, state, expires_at) VALUES
  ('v-a', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-b', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-race', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-retry', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-key-a', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-key-b', 'shop-a', 'ISSUED', '2099-01-01T00:00:00Z'),
  ('v-expired', 'shop-a', 'ISSUED', '2000-01-01T00:00:00Z'),
  ('v-other', 'shop-b', 'ISSUED', '2099-01-01T00:00:00Z');
