// routes/newsletter.js

const express = require('express');
const router  = express.Router();
const db      = require('../db');
const { sendNewsletterWelcome } = require('../emails');
const { notifyNewSubscriber } = require('../notifications/telegram');

// POST /api/newsletter
router.post('/', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: 'Email no válido' });
    }

    // Insertar (ignorar si ya existe)
    const result = await db.query(
      'INSERT INTO newsletter (email) VALUES ($1) ON CONFLICT (email) DO NOTHING RETURNING id',
      [email.toLowerCase().trim()]
    );

    if (result.rowCount > 0) {
      // Email de bienvenida solo a los nuevos
      sendNewsletterWelcome(email).catch(err => console.error('Error email newsletter:', err.message));

      // Notificación Telegram
      const totalRes = await db.query('SELECT COUNT(*) FROM newsletter WHERE active = true');
      notifyNewSubscriber(email, totalRes.rows[0].count);
    }

    res.json({ ok: true, message: 'Suscripción confirmada' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error del servidor' });
  }
});

// DELETE /api/newsletter — baja
router.delete('/', async (req, res) => {
  try {
    const { email } = req.body;
    await db.query('UPDATE newsletter SET active = false WHERE email = $1', [email]);
    res.json({ ok: true, message: 'Dado de baja correctamente' });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Error del servidor' });
  }
});

module.exports = router;
