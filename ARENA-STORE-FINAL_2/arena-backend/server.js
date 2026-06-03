// server.js — Punto de entrada principal

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const rateLimit  = require('express-rate-limit');
const path       = require('path');

const app = express();

/* ─── SEGURIDAD ─── */
app.use(helmet({ contentSecurityPolicy: false })); // CSP desactivado para servir el HTML
app.set('trust proxy', 1); // Necesario en Railway

/* ─── RATE LIMITING ─── */
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 100,
  message: { ok: false, error: 'Demasiadas peticiones. Intenta de nuevo en 15 minutos.' },
});
const checkoutLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hora
  max: 10,
  message: { ok: false, error: 'Demasiados intentos de pago. Intenta más tarde.' },
});
app.use('/api/', limiter);
app.use('/api/orders/create-checkout', checkoutLimiter);

/* ─── CORS ─── */
const allowedOrigins = [
  process.env.STORE_URL,
  'http://localhost:3000',
  'http://127.0.0.1:5500', // Live Server de VS Code
];
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) cb(null, true);
    else cb(new Error('No permitido por CORS'));
  },
  credentials: true,
}));

/* ─── WEBHOOK de Stripe ANTES del body parser ─── */
// (Stripe necesita el body en raw, no parseado)
const ordersRouter = require('./routes/orders');
app.use('/api/orders/webhook', express.raw({ type: 'application/json' }), (req, res, next) => {
  // El webhook maneja su propio middleware raw
  ordersRouter.handle(req, res, next);
});

/* ─── BODY PARSER ─── */
app.use(express.json({ limit: '1mb' }));

/* ─── RUTAS API ─── */
app.use('/api/products',   require('./routes/products'));
app.use('/api/orders',     ordersRouter);
app.use('/api/newsletter', require('./routes/newsletter'));
app.use('/api/coupons',    require('./routes/coupons'));
app.use('/api/reviews',    require('./routes/reviews'));
app.use('/api/admin',     require('./routes/admin'));

/* ─── RESUMEN DIARIO A LAS 21:00 ─── */
const { sendDailySummary } = require('./notifications/telegram');
function scheduleDailySummary() {
  const now     = new Date();
  const target  = new Date();
  target.setHours(21, 0, 0, 0);
  if (now > target) target.setDate(target.getDate() + 1); // si ya pasaron las 21h, mañana
  const msUntil = target - now;
  setTimeout(() => {
    sendDailyStats();
    setInterval(sendDailyStats, 24 * 60 * 60 * 1000); // cada 24h
  }, msUntil);
  console.log(`📊 Resumen diario programado en ${Math.round(msUntil/1000/60)} minutos`);
}

async function sendDailyStats() {
  try {
    const pool = require('./db');
    const today = new Date().toISOString().slice(0, 10);
    const [orders, subs] = await Promise.all([
      pool.query(`SELECT COUNT(*) as orders, COALESCE(SUM(total),0) as revenue FROM orders WHERE DATE(created_at)=CURRENT_DATE AND status IN ('paid','shipped','delivered')`),
      pool.query(`SELECT COUNT(*) as subs FROM newsletter WHERE DATE(created_at)=CURRENT_DATE`),
    ]);
    const pending = await pool.query(`SELECT COUNT(*) as p FROM orders WHERE status='pending'`);
    sendDailySummary({
      orders:      parseInt(orders.rows[0].orders),
      revenue:     parseFloat(orders.rows[0].revenue),
      subscribers: parseInt(subs.rows[0].subs),
      pending:     parseInt(pending.rows[0].p),
    });
  } catch(err) { console.error('Error resumen diario:', err.message); }
}

scheduleDailySummary();

/* ─── EMAIL DE RESEÑA A LOS 20 DÍAS ─── */
// Corre cada hora buscando pedidos que cumplan 20 días y no hayan recibido el email
const { sendReviewRequest } = require('./emails');
async function sendPendingReviewEmails() {
  try {
    const pool = require('./db');
    // Tokens no usados cuyo pedido tiene 20+ días y aún no se envió el email
    const tokens = await pool.query(`
      SELECT rt.*, o.customer_name, o.customer_email,
             p.name as product_name, p.image_url,
             o.id as order_id_ref
      FROM review_tokens rt
      JOIN orders o ON o.id = rt.order_id
      JOIN products p ON p.id = rt.product_id
      WHERE rt.used = false
        AND rt.expires_at > NOW()
        AND o.status IN ('shipped','delivered')
        AND o.created_at <= NOW() - INTERVAL '20 days'
        AND rt.created_at <= NOW() - INTERVAL '20 days'
        AND NOT EXISTS (
          SELECT 1 FROM reviews r
          WHERE r.order_id = rt.order_id AND r.product_id = rt.product_id
        )
    `);

    for (const t of tokens.rows) {
      try {
        await sendReviewRequest(
          { customer_name: t.customer_name, customer_email: t.customer_email },
          { name: t.product_name, image_url: t.image_url },
          t.token
        );
        console.log(`📧 Email reseña enviado: ${t.customer_email} — ${t.product_name}`);
      } catch(err) {
        console.error('Error email reseña:', err.message);
      }
    }
  } catch(err) {
    console.error('Error scheduler reseñas:', err.message);
  }
}

// Ejecutar cada hora
setInterval(sendPendingReviewEmails, 60 * 60 * 1000);
// Y también al arrancar (por si hubo emails pendientes)
setTimeout(sendPendingReviewEmails, 30 * 1000);

/* ─── HEALTH CHECK ─── */
app.get('/api/health', (req, res) => {
  res.json({ ok: true, status: 'running', env: process.env.NODE_ENV, ts: new Date().toISOString() });
});

/* ─── SERVIR FRONTEND ─── */
// Sirve los archivos estáticos de la tienda (carpeta /public)
app.use(express.static(path.join(__dirname, 'public')));

// Cualquier ruta no encontrada devuelve el index.html (SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/* ─── MANEJO DE ERRORES ─── */
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ ok: false, error: 'Error interno del servidor' });
});

/* ─── ARRANCAR ─── */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════╗
║  🏖  ARENA Store Backend             ║
║  Puerto: ${PORT}                        ║
║  Entorno: ${process.env.NODE_ENV || 'development'}              ║
╚══════════════════════════════════════╝`);
});

module.exports = app;
