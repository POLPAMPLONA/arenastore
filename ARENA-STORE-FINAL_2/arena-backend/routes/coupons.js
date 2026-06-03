// routes/coupons.js

const express = require('express');
const router  = express.Router();
const db      = require('../db');

/* ─── POST /api/coupons/validate ───
   El frontend llama aquí cuando el usuario introduce un código */
router.post('/validate', async (req, res) => {
  try {
    const { code, cart_total, email } = req.body;
    if (!code) return res.status(400).json({ ok: false, error: 'Introduce un código' });

    const result = await db.query(
      'SELECT * FROM coupons WHERE UPPER(code) = UPPER($1)',
      [code.trim()]
    );

    if (!result.rows.length) {
      return res.status(404).json({ ok: false, error: 'Cupón no válido' });
    }

    const c = result.rows[0];

    // Comprobaciones
    if (!c.active) {
      return res.status(400).json({ ok: false, error: 'Este cupón ya no está activo' });
    }
    if (c.expires_at && new Date(c.expires_at) < new Date()) {
      return res.status(400).json({ ok: false, error: 'Este cupón ha caducado' });
    }
    if (c.max_uses !== null && c.uses >= c.max_uses) {
      return res.status(400).json({ ok: false, error: 'Este cupón ha alcanzado el límite de usos' });
    }
    if (cart_total < parseFloat(c.min_order)) {
      return res.status(400).json({
        ok: false,
        error: `Este cupón requiere un pedido mínimo de ${parseFloat(c.min_order).toFixed(2).replace('.',',')}€`
      });
    }

    // Un email solo puede usar el mismo cupón una vez
    if (email) {
      const used = await db.query(
        'SELECT id FROM coupon_uses WHERE coupon_id = $1 AND LOWER(email) = LOWER($2)',
        [c.id, email]
      );
      if (used.rows.length) {
        return res.status(400).json({ ok: false, error: 'Ya has usado este cupón anteriormente' });
      }
    }

    // Calcular descuento
    const subtotal = parseFloat(cart_total);
    let discount = 0;
    if (c.type === 'percent') {
      discount = Math.round((subtotal * parseFloat(c.value) / 100) * 100) / 100;
    } else {
      discount = Math.min(parseFloat(c.value), subtotal); // no puede ser mayor que el total
    }

    res.json({
      ok:          true,
      coupon_id:   c.id,
      code:        c.code,
      description: c.description,
      type:        c.type,
      value:       parseFloat(c.value),
      discount:    discount,
      message:     c.type === 'percent'
        ? `✓ ${parseFloat(c.value)}% de descuento aplicado`
        : `✓ ${parseFloat(c.value).toFixed(2).replace('.',',')}€ de descuento aplicado`,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error del servidor' });
  }
});

module.exports = router;
