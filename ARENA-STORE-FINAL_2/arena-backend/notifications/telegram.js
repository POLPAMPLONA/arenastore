// notifications/telegram.js
// Envía mensajes a tu Telegram cuando ocurre algo importante en la tienda

const https = require('https');

/* ─── Enviar mensaje ─── */
function sendTelegram(text) {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return; // Si no está configurado, no hace nada

  const body = JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' });
  const req  = https.request({
    hostname: 'api.telegram.org',
    path:     `/bot${token}/sendMessage`,
    method:   'POST',
    headers:  { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  });
  req.on('error', err => console.error('Telegram error:', err.message));
  req.write(body);
  req.end();
}

/* ─── Nuevo pedido pagado ─── */
function notifyNewOrder(order) {
  const items = (order.items || [])
    .filter(i => i.name)
    .map(i => `  • ${i.name} × ${i.quantity}`)
    .join('\n');

  const ship = parseFloat(order.shipping_cost) === 0 ? 'Gratis ✓' : `${parseFloat(order.shipping_cost).toFixed(2)}€`;

  sendTelegram(
`🛒 <b>¡Nuevo pedido!</b>

📦 <b>${order.order_number}</b>
👤 ${order.customer_name}
📧 ${order.customer_email}

<b>Productos:</b>
${items || '—'}

💶 Envío: ${ship}
💰 <b>Total: ${parseFloat(order.total).toFixed(2)}€</b>

📍 ${order.address}, ${order.postal_code} ${order.city}, ${order.province}`
  );
}

/* ─── Stock bajo ─── */
function notifyLowStock(productName, stock) {
  sendTelegram(
`⚠️ <b>Stock bajo</b>

📦 ${productName}
🔢 Quedan solo <b>${stock} unidades</b>

Recuerda reponer antes de que se agote.`
  );
}

/* ─── Nuevo suscriptor ─── */
function notifyNewSubscriber(email, total) {
  sendTelegram(
`📧 <b>Nuevo suscriptor</b>

${email}
Total lista: <b>${total} personas</b>`
  );
}

/* ─── Resumen diario ─── */
function sendDailySummary(stats) {
  const emoji = stats.orders > 0 ? '🎉' : '😴';
  sendTelegram(
`${emoji} <b>Resumen del día — ARENA</b>

🛒 Pedidos: <b>${stats.orders}</b>
💰 Ingresos: <b>${parseFloat(stats.revenue || 0).toFixed(2)}€</b>
📧 Nuevos suscriptores: <b>${stats.subscribers}</b>
⏳ Pedidos pendientes: <b>${stats.pending}</b>

${stats.orders === 0 ? 'Sin ventas hoy. ¡Mañana será mejor! 💪' : '¡Buen día! Sigue así 🏖'}`
  );
}

module.exports = { notifyNewOrder, notifyLowStock, notifyNewSubscriber, sendDailySummary };
