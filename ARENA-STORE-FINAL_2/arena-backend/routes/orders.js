// routes/orders.js

const express = require('express');
const router  = express.Router();
const db      = require('../db');
const stripe  = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { sendOrderConfirmation, sendAdminNotification } = require('../emails');
const { notifyNewOrder, notifyLowStock } = require('../notifications/telegram');
const { generateReviewTokens } = require('./reviews');
const { v4: uuidv4 } = require('uuid');

/* ─── Generar número de pedido legible ─── */
function generateOrderNumber() {
  const date = new Date();
  const d = date.getFullYear().toString().slice(2) +
            String(date.getMonth()+1).padStart(2,'0') +
            String(date.getDate()).padStart(2,'0');
  const rand = Math.floor(Math.random()*9000+1000);
  return `AR-${d}-${rand}`;
}

/* ─── Validar stock de productos ─── */
async function validateStock(items) {
  for (const item of items) {
    const result = await db.query('SELECT stock, name FROM products WHERE id = $1 AND active = true', [item.product_id]);
    if (!result.rows.length) throw new Error(`Producto ${item.product_id} no encontrado`);
    if (result.rows[0].stock < item.quantity) throw new Error(`Sin stock suficiente: ${result.rows[0].name}`);
  }
}

/* ─── POST /api/orders/create-checkout ───
   Crea sesión de Stripe Checkout y devuelve la URL de pago */
router.post('/create-checkout', async (req, res) => {
  try {
    const { customer, items } = req.body;

    // Validaciones básicas
    if (!customer?.email || !customer?.name) return res.status(400).json({ ok:false, error:'Datos del cliente incompletos' });
    if (!items?.length) return res.status(400).json({ ok:false, error:'Cesta vacía' });

    // Verificar stock
    await validateStock(items);

    // Calcular total
    const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const shipping = subtotal >= 40 ? 0 : 4.95;
    const total    = subtotal + shipping;

    // Crear líneas para Stripe
    const lineItems = items.map(item => ({
      price_data: {
        currency: 'eur',
        product_data: { name: item.name, images: item.image ? [`${process.env.STORE_URL}${item.image}`] : [] },
        unit_amount: Math.round(item.price * 100), // Stripe usa céntimos
      },
      quantity: item.quantity,
    }));

    // Añadir envío si aplica
    if (shipping > 0) {
      lineItems.push({
        price_data: {
          currency: 'eur',
          product_data: { name: '🚚 Envío estándar (3-5 días)' },
          unit_amount: Math.round(shipping * 100),
        },
        quantity: 1,
      });
    }

    // Guardar pedido pendiente en DB
    const orderNumber = generateOrderNumber();
    const orderResult = await db.query(`
      INSERT INTO orders (order_number, status, customer_name, customer_email, customer_phone,
        address, city, postal_code, province, subtotal, shipping_cost, total, payment_method)
      VALUES ($1,'pending',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'stripe')
      RETURNING id`,
      [orderNumber, customer.name, customer.email, customer.phone || null,
       customer.address, customer.city, customer.postal_code, customer.province,
       subtotal.toFixed(2), shipping.toFixed(2), total.toFixed(2)]
    );
    const orderId = orderResult.rows[0].id;

    // Guardar items del pedido
    for (const item of items) {
      await db.query(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [orderId, item.product_id, item.name, item.quantity,
         item.price.toFixed(2), (item.price * item.quantity).toFixed(2)]
      );
    }

    // Crear sesión de Stripe Checkout
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      customer_email: customer.email,
      success_url: `${process.env.STORE_URL}/?pedido=ok&order=${orderNumber}`,
      cancel_url:  `${process.env.STORE_URL}/?pedido=cancelado`,
      metadata: { order_id: orderId.toString(), order_number: orderNumber },
      locale: 'es',
    });

    // Guardar ID de sesión de Stripe
    await db.query('UPDATE orders SET stripe_session_id = $1 WHERE id = $2', [session.id, orderId]);

    res.json({ ok: true, url: session.url, order_number: orderNumber });

  } catch (err) {
    console.error('Error creando checkout:', err.message);
    res.status(500).json({ ok: false, error: err.message || 'Error al procesar el pedido' });
  }
});

/* ─── POST /api/orders/webhook ───
   Stripe llama aquí cuando el pago se confirma */
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const orderId = parseInt(session.metadata.order_id);

    try {
      // Actualizar pedido a 'paid'
      await db.query(
        'UPDATE orders SET status=$1, stripe_payment_intent=$2, updated_at=NOW() WHERE id=$3',
        ['paid', session.payment_intent, orderId]
      );

      // Reducir stock
      const items = await db.query('SELECT product_id, quantity FROM order_items WHERE order_id = $1', [orderId]);
      for (const item of items.rows) {
        await db.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [item.quantity, item.product_id]);
      }

      // Obtener pedido completo para emails
      const orderRes = await db.query('SELECT * FROM orders WHERE id = $1', [orderId]);
      const itemsRes = await db.query('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
      const order = { ...orderRes.rows[0], items: itemsRes.rows };

      // Enviar emails y notificación Telegram (sin bloquear la respuesta al webhook)
      Promise.all([
        sendOrderConfirmation(order),
        sendAdminNotification(order),
      ]).catch(err => console.error('Error enviando emails:', err.message));

      // Notificación instantánea en Telegram
      notifyNewOrder(order);

      // Generar tokens de reseña (se enviarán por email a los 20 días)
      generateReviewTokens(orderId, session.customer_email || order.customer_email, items.rows);

      // Avisar si algún producto tiene poco stock tras el pedido
      for (const item of items.rows) {
        const prod = await db.query('SELECT name, stock FROM products WHERE id = $1', [item.product_id]);
        if (prod.rows[0] && prod.rows[0].stock <= 5) {
          notifyLowStock(prod.rows[0].name, prod.rows[0].stock);
        }
      }

      console.log(`✅ Pedido ${session.metadata.order_number} pagado`);
    } catch (err) {
      console.error('Error procesando webhook:', err.message);
    }
  }

  res.json({ received: true });
});

/* ─── GET /api/orders/:orderNumber ───
   Consultar estado de un pedido (para la página de éxito) */
router.get('/:orderNumber', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT order_number, status, customer_name, total, created_at FROM orders WHERE order_number = $1',
      [req.params.orderNumber]
    );
    if (!result.rows.length) return res.status(404).json({ ok: false, error: 'Pedido no encontrado' });
    res.json({ ok: true, order: result.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Error del servidor' });
  }
});

module.exports = router;
