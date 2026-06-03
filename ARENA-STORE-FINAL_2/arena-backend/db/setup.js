// db/setup.js — Crea todas las tablas en PostgreSQL

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function setup() {
  const client = await pool.connect();
  try {
    console.log('📦 Creando tablas...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id          SERIAL PRIMARY KEY,
        name        TEXT NOT NULL,
        category    TEXT NOT NULL,
        price       NUMERIC(10,2) NOT NULL,
        stock       INTEGER NOT NULL DEFAULT 0,
        image_url   TEXT,
        badge       TEXT,
        active          BOOLEAN DEFAULT true,
        aliexpress_url  TEXT DEFAULT NULL,
        created_at      TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id              SERIAL PRIMARY KEY,
        order_number    TEXT UNIQUE NOT NULL,
        status          TEXT NOT NULL DEFAULT 'pending',
        -- 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled'
        customer_name   TEXT NOT NULL,
        customer_email  TEXT NOT NULL,
        customer_phone  TEXT,
        address         TEXT NOT NULL,
        city            TEXT NOT NULL,
        postal_code     TEXT NOT NULL,
        province        TEXT NOT NULL,
        subtotal        NUMERIC(10,2) NOT NULL,
        shipping_cost   NUMERIC(10,2) NOT NULL DEFAULT 0,
        total           NUMERIC(10,2) NOT NULL,
        payment_method  TEXT,
        stripe_session_id TEXT,
        stripe_payment_intent TEXT,
        notes           TEXT,
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        updated_at      TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id          SERIAL PRIMARY KEY,
        order_id    INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        product_id  INTEGER REFERENCES products(id),
        product_name TEXT NOT NULL,
        quantity    INTEGER NOT NULL,
        unit_price  NUMERIC(10,2) NOT NULL,
        total_price NUMERIC(10,2) NOT NULL
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS newsletter (
        id          SERIAL PRIMARY KEY,
        email       TEXT UNIQUE NOT NULL,
        active          BOOLEAN DEFAULT true,
        aliexpress_url  TEXT DEFAULT NULL,
        created_at      TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS coupons (
        id              SERIAL PRIMARY KEY,
        code            TEXT UNIQUE NOT NULL,
        description     TEXT,
        type            TEXT NOT NULL DEFAULT 'percent',
        -- 'percent' = % descuento | 'fixed' = € fijo
        value           NUMERIC(10,2) NOT NULL,
        min_order       NUMERIC(10,2) DEFAULT 0,
        -- Importe mínimo del pedido para aplicarlo
        max_uses        INTEGER DEFAULT NULL,
        -- NULL = usos ilimitados
        uses            INTEGER DEFAULT 0,
        active          BOOLEAN DEFAULT true,
        expires_at      TIMESTAMPTZ DEFAULT NULL,
        created_at      TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS coupon_uses (
        id          SERIAL PRIMARY KEY,
        coupon_id   INTEGER REFERENCES coupons(id),
        order_id    INTEGER REFERENCES orders(id),
        email       TEXT NOT NULL,
        discount    NUMERIC(10,2) NOT NULL,
        used_at     TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Añadir columna de descuento a orders si no existe
    await client.query(`
      ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS coupon_code   TEXT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS discount      NUMERIC(10,2) DEFAULT 0;
    `);

    // Cupones iniciales
    await client.query(`
      INSERT INTO coupons (code, description, type, value, min_order, max_uses) VALUES
        ('ARENA5',    'Bienvenida newsletter — 5% descuento', 'percent', 5,    0,  NULL),
        ('VERANO10',  'Campaña verano — 10% descuento',       'percent', 10,   0,  100),
        ('TIKTOK',    'Código TikTok — 2€ descuento',         'fixed',   2,    15, 200),
        ('PRIMERACOMPRA', 'Primera compra — 3€',              'fixed',   3,    20, NULL)
      ON CONFLICT DO NOTHING;
    `);

    // Tabla de reseñas
    await client.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id          SERIAL PRIMARY KEY,
        product_id  INTEGER REFERENCES products(id),
        order_id    INTEGER REFERENCES orders(id),
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        title       TEXT,
        body        TEXT,
        verified    BOOLEAN DEFAULT true,
        approved    BOOLEAN DEFAULT false,
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Token único para que el cliente acceda al formulario de reseña
    await client.query(`
      CREATE TABLE IF NOT EXISTS review_tokens (
        id          SERIAL PRIMARY KEY,
        token       TEXT UNIQUE NOT NULL,
        order_id    INTEGER REFERENCES orders(id),
        product_id  INTEGER REFERENCES products(id),
        email       TEXT NOT NULL,
        used        BOOLEAN DEFAULT false,
        expires_at  TIMESTAMPTZ DEFAULT NOW() + INTERVAL '30 days',
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Índices para búsquedas rápidas
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(customer_email);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);`);

    // Productos iniciales (dropshipping AliExpress)
    await client.query(`
      INSERT INTO products (name, category, price, stock, image_url, badge, aliexpress_url) VALUES
        ('Set Silla Playa con Sombrilla — Amarillo y Verde', 'sillas',    27.99, 999, '/img/silla-amarilla-verde.png', 'new',  'https://es.aliexpress.com/item/1005012374422634.html'),
        ('Set Silla Doble con Sombrilla y Nevera Portátil',  'sillas',    49.99, 999, '/img/silla-doble-azul.png',    'hot',  'https://es.aliexpress.com/item/1005012041904021.html'),
        ('Bolso de Playa Ganchillo — Natural',               'accesorios',14.99, 999, '/img/bolso-playa.png',         '',     'https://es.aliexpress.com/item/1005012203588025.html'),
        ('Parasol de Playa Rayas Azul con Funda',            'sombrillas',21.99, 999, '/img/parasol-rayas.png',       'new',  'https://es.aliexpress.com/item/1005009112560330.html')
      ON CONFLICT DO NOTHING;
    `);

    console.log('✅ Base de datos lista.');
  } catch (err) {
    console.error('❌ Error:', err.message);
  } finally {
    client.release();
    pool.end();
  }
}

setup();
