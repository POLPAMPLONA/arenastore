// routes/reviews.js

const express = require('express');
const router  = express.Router();
const db      = require('../db');
const crypto  = require('crypto');

/* ─── GET /api/reviews?product_id=X ───
   Reseñas aprobadas de un producto */
router.get('/', async (req, res) => {
  try {
    const { product_id } = req.query;
    if (!product_id) return res.status(400).json({ ok: false, error: 'Falta product_id' });

    const reviews = await db.query(`
      SELECT id, customer_name, rating, title, body, verified, created_at
      FROM reviews
      WHERE product_id = $1 AND approved = true
      ORDER BY created_at DESC`,
      [product_id]
    );

    const stats = await db.query(`
      SELECT
        COUNT(*) as total,
        ROUND(AVG(rating)::numeric, 1) as average,
        COUNT(*) FILTER (WHERE rating=5) as five,
        COUNT(*) FILTER (WHERE rating=4) as four,
        COUNT(*) FILTER (WHERE rating=3) as three,
        COUNT(*) FILTER (WHERE rating=2) as two,
        COUNT(*) FILTER (WHERE rating=1) as one
      FROM reviews
      WHERE product_id = $1 AND approved = true`,
      [product_id]
    );

    res.json({ ok: true, reviews: reviews.rows, stats: stats.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── GET /api/reviews/form?token=XXX ───
   Valida el token y devuelve los datos del producto para mostrar el formulario */
router.get('/form', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ ok: false, error: 'Token inválido' });

    const result = await db.query(`
      SELECT rt.*, p.name as product_name, p.image_url
      FROM review_tokens rt
      JOIN products p ON p.id = rt.product_id
      WHERE rt.token = $1`,
      [token]
    );

    if (!result.rows.length) return res.status(404).json({ ok: false, error: 'Enlace no válido' });
    const t = result.rows[0];
    if (t.used)                          return res.status(400).json({ ok: false, error: 'Este enlace ya ha sido usado' });
    if (new Date(t.expires_at) < new Date()) return res.status(400).json({ ok: false, error: 'Este enlace ha caducado' });

    // Comprobar si ya dejó reseña para este producto/pedido
    const existing = await db.query(
      'SELECT id FROM reviews WHERE order_id = $1 AND product_id = $2',
      [t.order_id, t.product_id]
    );
    if (existing.rows.length) return res.status(400).json({ ok: false, error: 'Ya has dejado una reseña para este producto' });

    res.json({ ok: true, product_name: t.product_name, image_url: t.image_url, token });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── POST /api/reviews ───
   El cliente envía su reseña */
router.post('/', async (req, res) => {
  try {
    const { token, rating, title, body } = req.body;
    if (!token || !rating) return res.status(400).json({ ok: false, error: 'Faltan campos obligatorios' });
    if (rating < 1 || rating > 5) return res.status(400).json({ ok: false, error: 'Valoración no válida' });

    // Validar token
    const tokenRes = await db.query(
      'SELECT * FROM review_tokens WHERE token = $1 AND used = false AND expires_at > NOW()',
      [token]
    );
    if (!tokenRes.rows.length) return res.status(400).json({ ok: false, error: 'Enlace no válido o caducado' });
    const t = tokenRes.rows[0];

    // Obtener nombre del cliente
    const orderRes = await db.query('SELECT customer_name FROM orders WHERE id = $1', [t.order_id]);
    const name = orderRes.rows[0]?.customer_name || 'Cliente verificado';
    const firstName = name.split(' ')[0]; // Solo el nombre, sin apellidos

    // Guardar reseña (pendiente de aprobación)
    await db.query(`
      INSERT INTO reviews (product_id, order_id, customer_name, customer_email, rating, title, body, verified, approved)
      VALUES ($1,$2,$3,$4,$5,$6,$7,true,false)`,
      [t.product_id, t.order_id, firstName, t.email,
       parseInt(rating), title?.trim()||null, body?.trim()||null]
    );

    // Marcar token como usado
    await db.query('UPDATE review_tokens SET used = true WHERE id = $1', [t.id]);

    res.json({ ok: true, message: '¡Gracias por tu reseña! La publicaremos en breve.' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── Función para generar tokens de reseña (llamada desde orders.js) ─── */
async function generateReviewTokens(orderId, customerEmail, items) {
  try {
    for (const item of items) {
      const token = crypto.randomBytes(32).toString('hex');
      await db.query(`
        INSERT INTO review_tokens (token, order_id, product_id, email)
        VALUES ($1,$2,$3,$4)`,
        [token, orderId, item.product_id, customerEmail]
      );
    }
  } catch (err) {
    console.error('Error generando review tokens:', err.message);
  }
}

module.exports = router;
module.exports.generateReviewTokens = generateReviewTokens;
