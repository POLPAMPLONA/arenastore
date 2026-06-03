// routes/admin.js — Panel de administración

const express = require('express');
const router  = express.Router();
const db      = require('../db');

/* ─── Middleware de autenticación simple ─── */
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  if (token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ ok: false, error: 'No autorizado' });
  }
  next();
}

/* ─── GET /api/admin/dashboard ─── */
router.get('/dashboard', requireAdmin, async (req, res) => {
  try {
    const [
      totalOrders,
      paidOrders,
      todayOrders,
      totalRevenue,
      todayRevenue,
      pendingOrders,
      subscribers,
      recentOrders,
      topProducts,
    ] = await Promise.all([
      db.query(`SELECT COUNT(*) FROM orders`),
      db.query(`SELECT COUNT(*) FROM orders WHERE status = 'paid'`),
      db.query(`SELECT COUNT(*) FROM orders WHERE DATE(created_at) = CURRENT_DATE`),
      db.query(`SELECT COALESCE(SUM(total),0) as total FROM orders WHERE status IN ('paid','shipped','delivered')`),
      db.query(`SELECT COALESCE(SUM(total),0) as total FROM orders WHERE status IN ('paid','shipped','delivered') AND DATE(created_at) = CURRENT_DATE`),
      db.query(`SELECT COUNT(*) FROM orders WHERE status = 'pending'`),
      db.query(`SELECT COUNT(*) FROM newsletter WHERE active = true`),
      db.query(`SELECT id, order_number, customer_name, customer_email, total, status, created_at FROM orders ORDER BY created_at DESC LIMIT 5`),
      db.query(`
        SELECT p.name, SUM(oi.quantity) as units_sold, SUM(oi.total_price) as revenue
        FROM order_items oi
        JOIN products p ON p.id = oi.product_id
        JOIN orders o ON o.id = oi.order_id
        WHERE o.status IN ('paid','shipped','delivered')
        GROUP BY p.id, p.name
        ORDER BY units_sold DESC
        LIMIT 5
      `),
    ]);

    res.json({
      ok: true,
      stats: {
        total_orders:   parseInt(totalOrders.rows[0].count),
        paid_orders:    parseInt(paidOrders.rows[0].count),
        today_orders:   parseInt(todayOrders.rows[0].count),
        total_revenue:  parseFloat(totalRevenue.rows[0].total),
        today_revenue:  parseFloat(todayRevenue.rows[0].total),
        pending_orders: parseInt(pendingOrders.rows[0].count),
        subscribers:    parseInt(subscribers.rows[0].count),
      },
      recent_orders: recentOrders.rows,
      top_products:  topProducts.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── GET /api/admin/orders ─── */
router.get('/orders', requireAdmin, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = '';
    const params = [];
    if (status && status !== 'all') {
      params.push(status);
      where = `WHERE o.status = $${params.length}`;
    }
    params.push(parseInt(limit), offset);

    const orders = await db.query(`
      SELECT o.*,
        json_agg(json_build_object(
          'name', oi.product_name,
          'quantity', oi.quantity,
          'unit_price', oi.unit_price,
          'total_price', oi.total_price
        )) as items
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
      ${where}
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params);

    const total = await db.query(`SELECT COUNT(*) FROM orders ${where}`, params.slice(0, -2));

    res.json({
      ok: true,
      orders: orders.rows,
      total: parseInt(total.rows[0].count),
      page: parseInt(page),
      pages: Math.ceil(parseInt(total.rows[0].count) / parseInt(limit)),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── PATCH /api/admin/orders/:id/status ─── */
router.patch('/orders/:id/status', requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending','paid','shipped','delivered','cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ ok: false, error: 'Estado no válido' });
    }
    await db.query(
      'UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2',
      [status, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── GET /api/admin/products ─── */
router.get('/products', requireAdmin, async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM products ORDER BY id ASC');
    res.json({ ok: true, products: result.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── PATCH /api/admin/products/:id ─── */
router.patch('/products/:id', requireAdmin, async (req, res) => {
  try {
    const { stock, price, active, badge, aliexpress_url } = req.body;
    const fields = [];
    const values = [];
    if (stock           !== undefined) { values.push(parseInt(stock));          fields.push(`stock = $${values.length}`); }
    if (price           !== undefined) { values.push(parseFloat(price));        fields.push(`price = $${values.length}`); }
    if (active          !== undefined) { values.push(Boolean(active));          fields.push(`active = $${values.length}`); }
    if (badge           !== undefined) { values.push(badge || null);            fields.push(`badge = $${values.length}`); }
    if (aliexpress_url  !== undefined) { values.push(aliexpress_url || null);   fields.push(`aliexpress_url = $${values.length}`); }
    if (!fields.length) return res.status(400).json({ ok: false, error: 'Nada que actualizar' });
    values.push(req.params.id);
    await db.query(`UPDATE products SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── GET /api/admin/newsletter ─── */
router.get('/newsletter', requireAdmin, async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM newsletter ORDER BY created_at DESC');
    res.json({ ok: true, subscribers: result.rows, total: result.rowCount });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── GET /api/admin/verify ─── */
router.get('/verify', requireAdmin, (req, res) => {
  res.json({ ok: true });
});


/* ─── GET /api/admin/coupons ─── */
router.get('/coupons', requireAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT c.*,
        COUNT(cu.id) as total_uses,
        COALESCE(SUM(cu.discount),0) as total_discounted
      FROM coupons c
      LEFT JOIN coupon_uses cu ON cu.coupon_id = c.id
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `);
    res.json({ ok: true, coupons: result.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── POST /api/admin/coupons ─── */
router.post('/coupons', requireAdmin, async (req, res) => {
  try {
    const { code, description, type, value, min_order, max_uses, expires_at } = req.body;
    if (!code || !type || !value) return res.status(400).json({ ok: false, error: 'Faltan campos obligatorios' });
    const result = await db.query(`
      INSERT INTO coupons (code, description, type, value, min_order, max_uses, expires_at)
      VALUES (UPPER($1),$2,$3,$4,$5,$6,$7) RETURNING *`,
      [code.trim(), description||null, type, parseFloat(value),
       parseFloat(min_order||0), max_uses||null, expires_at||null]
    );
    res.json({ ok: true, coupon: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ ok: false, error: 'Ese código ya existe' });
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── PATCH /api/admin/coupons/:id ─── */
router.patch('/coupons/:id', requireAdmin, async (req, res) => {
  try {
    const { active } = req.body;
    await db.query('UPDATE coupons SET active = $1 WHERE id = $2', [Boolean(active), req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── DELETE /api/admin/coupons/:id ─── */
router.delete('/coupons/:id', requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM coupons WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});


/* ─── GET /api/admin/reviews ─── */
router.get('/reviews', requireAdmin, async (req, res) => {
  try {
    const { approved } = req.query;
    let where = '';
    if (approved === 'true')  where = 'WHERE r.approved = true';
    if (approved === 'false') where = 'WHERE r.approved = false';

    const result = await db.query(`
      SELECT r.*, p.name as product_name
      FROM reviews r
      JOIN products p ON p.id = r.product_id
      ${where}
      ORDER BY r.created_at DESC
    `);
    res.json({ ok: true, reviews: result.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── PATCH /api/admin/reviews/:id ─── */
router.patch('/reviews/:id', requireAdmin, async (req, res) => {
  try {
    const { approved } = req.body;
    await db.query('UPDATE reviews SET approved = $1 WHERE id = $2', [Boolean(approved), req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ─── DELETE /api/admin/reviews/:id ─── */
router.delete('/reviews/:id', requireAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM reviews WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

module.exports = router;
