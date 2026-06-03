// routes/products.js

const express = require('express');
const router  = express.Router();
const db      = require('../db');

// GET /api/products — todos los productos activos
router.get('/', async (req, res) => {
  try {
    const { category } = req.query;
    let query = 'SELECT * FROM products WHERE active = true';
    const params = [];
    if (category && category !== 'all') {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }
    query += ' ORDER BY id ASC';
    const result = await db.query(query, params);
    res.json({ ok: true, products: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cargar productos' });
  }
});

// GET /api/products/:id — producto individual
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM products WHERE id = $1 AND active = true', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ ok: false, error: 'Producto no encontrado' });
    res.json({ ok: true, product: result.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Error del servidor' });
  }
});

module.exports = router;
