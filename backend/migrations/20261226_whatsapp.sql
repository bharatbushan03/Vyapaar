-- PostgreSQL. Existing orders remain app orders. Times on drafts and pickup_at are UTC.
-- FastAPI startup also creates these tables/columns for SQLite and PostgreSQL.
BEGIN;
ALTER TABLE pickup_orders ADD COLUMN IF NOT EXISTS source varchar(16) NOT NULL DEFAULT 'app';
ALTER TABLE pickup_orders ADD COLUMN IF NOT EXISTS pickup_at timestamp;
CREATE TABLE IF NOT EXISTS whatsapp_channels (
  shop_id integer PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false, number varchar(16) NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS whatsapp_order_drafts (
  id varchar(36) PRIMARY KEY, shop_id integer NOT NULL REFERENCES shops(id),
  account_id integer NOT NULL REFERENCES accounts(id),
  request_hash varchar(64) NOT NULL UNIQUE, review_hash varchar(64) UNIQUE,
  requested json NOT NULL, proposed json, pickup_at timestamp NOT NULL,
  created_at timestamp NOT NULL, expires_at timestamp NOT NULL,
  status varchar(24) NOT NULL CHECK (status IN ('pending','accepted','revision_requested','rejected','confirmed','expired')),
  version integer NOT NULL DEFAULT 1, confirmed_order_id varchar(36) UNIQUE REFERENCES pickup_orders(id)
);
CREATE INDEX IF NOT EXISTS ix_wa_shop_created ON whatsapp_order_drafts(shop_id, created_at);
CREATE INDEX IF NOT EXISTS ix_wa_account_created ON whatsapp_order_drafts(account_id, created_at);
CREATE INDEX IF NOT EXISTS ix_whatsapp_order_drafts_expires_at ON whatsapp_order_drafts(expires_at);
ALTER TABLE whatsapp_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_order_drafts ENABLE ROW LEVEL SECURITY;
COMMIT;
