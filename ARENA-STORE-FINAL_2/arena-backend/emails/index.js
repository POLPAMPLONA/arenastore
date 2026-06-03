// emails/index.js — Plantillas y envío de emails

const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host:   process.env.EMAIL_HOST,
  port:   parseInt(process.env.EMAIL_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

/* ── Plantilla base ── */
function baseTemplate(content) {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARENA Store</title>
<style>
  body{margin:0;padding:0;background:#FAF8F4;font-family:'Helvetica Neue',Arial,sans-serif;color:#0E0E0C;}
  .wrap{max-width:560px;margin:0 auto;padding:2rem 1rem;}
  .header{background:#0E0E0C;padding:2rem;text-align:center;margin-bottom:2rem;}
  .brand{font-size:2rem;letter-spacing:.3em;color:white;font-weight:300;}
  .brand em{color:#C4633A;font-style:italic;}
  .box{background:white;border:1px solid rgba(14,14,12,0.1);padding:2rem;margin-bottom:1.5rem;}
  .label{font-size:.68rem;letter-spacing:.2em;text-transform:uppercase;color:#6B6B60;margin-bottom:.3rem;}
  .value{font-size:1rem;color:#0E0E0C;font-weight:500;}
  .divider{border:none;border-top:1px solid rgba(14,14,12,0.1);margin:1.5rem 0;}
  .item-row{display:flex;justify-content:space-between;padding:.5rem 0;border-bottom:1px solid rgba(14,14,12,0.07);font-size:.88rem;}
  .total-row{display:flex;justify-content:space-between;padding:.6rem 0;font-weight:600;font-size:1rem;color:#C4633A;}
  .btn{display:inline-block;background:#0E0E0C;color:white;padding:.9rem 2rem;text-decoration:none;font-size:.75rem;letter-spacing:.15em;text-transform:uppercase;font-weight:600;margin:1rem 0;}
  .footer{text-align:center;font-size:.75rem;color:#6B6B60;padding-top:1rem;}
  .order-num{background:#F2EDE4;border-left:3px solid #C4633A;padding:1rem 1.5rem;font-size:1.1rem;font-weight:600;color:#C4633A;margin-bottom:1.5rem;}
</style>
</head>
<body>
<div class="wrap">
  <div class="header"><div class="brand">AR<em>E</em>NA</div></div>
  ${content}
  <div class="footer">
    <p>© ${new Date().getFullYear()} ARENA Store · <a href="mailto:${process.env.ADMIN_EMAIL}" style="color:#C4633A">${process.env.ADMIN_EMAIL}</a></p>
    <p style="margin-top:.3rem;font-size:.68rem;">Enviamos a toda España · Devoluciones 30 días</p>
  </div>
</div>
</body>
</html>`;
}

/* ── Email confirmación al cliente ── */
async function sendOrderConfirmation(order) {
  const itemsHtml = order.items.map(item => `
    <div class="item-row">
      <span>${item.product_name} × ${item.quantity}</span>
      <span>${(item.total_price).toFixed(2).replace('.',',')}€</span>
    </div>`).join('');

  const html = baseTemplate(`
    <h2 style="font-weight:300;font-size:1.6rem;margin-bottom:1rem;">¡Pedido confirmado!</h2>
    <p style="color:#6B6B60;line-height:1.7;margin-bottom:1.5rem;">
      Hola <strong>${order.customer_name}</strong>, hemos recibido tu pedido correctamente. 
      Lo prepararemos y recibirás un email cuando salga en camino.
    </p>
    <div class="order-num">Pedido ${order.order_number}</div>
    <div class="box">
      <div class="label">Productos</div>
      ${itemsHtml}
      <div class="item-row" style="color:#6B6B60">
        <span>Envío</span>
        <span>${order.shipping_cost == 0 ? 'Gratis ✓' : order.shipping_cost.toFixed(2).replace('.',',')+'€'}</span>
      </div>
      <div class="total-row">
        <span>Total pagado</span>
        <span>${parseFloat(order.total).toFixed(2).replace('.',',')}€</span>
      </div>
    </div>
    <div class="box">
      <div class="label">Dirección de entrega</div>
      <div class="value">${order.customer_name}</div>
      <div style="font-size:.88rem;color:#6B6B60;margin-top:.3rem;line-height:1.6">
        ${order.address}<br>
        ${order.postal_code} ${order.city}, ${order.province}
      </div>
    </div>
    <div class="box">
      <div class="label">Entrega estimada</div>
      <div class="value">3-5 días hábiles</div>
      <p style="font-size:.78rem;color:#6B6B60;margin-top:.4rem;">
        Te enviaremos el número de seguimiento cuando salga tu pedido.
      </p>
    </div>
    <p style="font-size:.82rem;color:#6B6B60;line-height:1.7;">
      ¿Alguna duda? Escríbenos a 
      <a href="mailto:${process.env.ADMIN_EMAIL}" style="color:#C4633A">${process.env.ADMIN_EMAIL}</a> 
      y te respondemos en menos de 24h.
    </p>
  `);

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to:   order.customer_email,
    subject: `✓ Pedido ${order.order_number} confirmado — ARENA Store`,
    html,
  });
}

/* ── Email notificación al admin ── */
async function sendAdminNotification(order) {
  const itemsHtml = order.items.map(i =>
    `<tr><td style="padding:.4rem .6rem">${i.product_name}</td><td style="padding:.4rem .6rem;text-align:center">${i.quantity}</td><td style="padding:.4rem .6rem;text-align:right">${parseFloat(i.total_price).toFixed(2)}€</td></tr>`
  ).join('');

  const html = baseTemplate(`
    <h2 style="font-weight:300;font-size:1.4rem;margin-bottom:1rem;">🛒 Nuevo pedido recibido</h2>
    <div class="order-num">${order.order_number} · ${parseFloat(order.total).toFixed(2).replace('.',',')}€</div>
    <div class="box">
      <div class="label">Cliente</div>
      <div class="value">${order.customer_name}</div>
      <div style="font-size:.85rem;color:#6B6B60;margin-top:.3rem">
        📧 ${order.customer_email}<br>
        📱 ${order.customer_phone || '—'}<br>
        📦 ${order.address}, ${order.postal_code} ${order.city}, ${order.province}
      </div>
    </div>
    <div class="box">
      <table style="width:100%;border-collapse:collapse;font-size:.85rem">
        <thead><tr style="border-bottom:1px solid #E8DFD0">
          <th style="text-align:left;padding:.4rem .6rem;font-size:.68rem;letter-spacing:.1em;text-transform:uppercase;color:#6B6B60">Producto</th>
          <th style="padding:.4rem .6rem;font-size:.68rem;text-transform:uppercase;color:#6B6B60">Qty</th>
          <th style="text-align:right;padding:.4rem .6rem;font-size:.68rem;text-transform:uppercase;color:#6B6B60">Total</th>
        </tr></thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      <div class="total-row">
        <span>Total</span>
        <span>${parseFloat(order.total).toFixed(2).replace('.',',')}€</span>
      </div>
    </div>
    <p style="font-size:.8rem;color:#6B6B60">Pago: <strong>${order.payment_method}</strong></p>
  `);

  await transporter.sendMail({
    from:    process.env.EMAIL_FROM,
    to:      process.env.ADMIN_EMAIL,
    subject: `🛒 Nuevo pedido ${order.order_number} — ${parseFloat(order.total).toFixed(2)}€`,
    html,
  });
}

/* ── Email newsletter bienvenida ── */
async function sendNewsletterWelcome(email) {
  const html = baseTemplate(`
    <h2 style="font-weight:300;font-size:1.5rem;margin-bottom:1rem;">¡Bienvenido a ARENA!</h2>
    <p style="color:#6B6B60;line-height:1.8;margin-bottom:1.5rem;">
      Ya eres parte de nuestra comunidad. Serás el primero en enterarte de nuevos productos, 
      ofertas exclusivas y descuentos especiales para suscriptores.
    </p>
    <div class="box" style="text-align:center">
      <p style="font-size:.88rem;color:#6B6B60;margin-bottom:1rem;">Como bienvenida, tienes un <strong style="color:#C4633A">5% de descuento</strong> en tu primer pedido.</p>
      <div style="background:#F2EDE4;padding:1rem;font-size:1.2rem;font-weight:600;letter-spacing:.2em;color:#C4633A;margin-bottom:1rem">ARENA5</div>
      <a href="${process.env.STORE_URL}" class="btn">Ver colección</a>
    </div>
    <p style="font-size:.72rem;color:#6B6B60;margin-top:1rem;">
      Si no te suscribiste a esta newsletter, ignora este email. 
      Puedes darte de baja en cualquier momento.
    </p>
  `);

  await transporter.sendMail({
    from:    process.env.EMAIL_FROM,
    to:      email,
    subject: `Bienvenido a ARENA Store 🏖 + 5% de descuento`,
    html,
  });
}

/* ── Email solicitud de reseña (se envía a los 20 días) ── */
async function sendReviewRequest(order, product, reviewToken) {
  const reviewUrl = `${process.env.STORE_URL}/review?token=${reviewToken}`;
  const stars = '★'.repeat(5);

  const html = baseTemplate(`
    <h2 style="font-weight:300;font-size:1.5rem;margin-bottom:.5rem;">¿Qué te pareció?</h2>
    <p style="color:#6B6B60;line-height:1.8;margin-bottom:1.5rem;">
      Hola <strong>${order.customer_name.split(' ')[0]}</strong>, hace unos días recibiste tu pedido de ARENA.
      Nos encantaría saber qué te pareció.
    </p>
    <div class="box" style="text-align:center">
      ${product.image_url ? `<img src="${process.env.STORE_URL}${product.image_url}" alt="${product.name}" style="width:120px;height:160px;object-fit:cover;margin-bottom:1rem">` : ''}
      <div style="font-size:.82rem;color:#6B6B60;margin-bottom:.3rem">${product.name}</div>
      <div style="font-size:1.5rem;color:#B8975A;letter-spacing:.1em;margin-bottom:1.2rem">${stars}</div>
      <a href="${reviewUrl}" class="btn" style="display:inline-block">Dejar mi valoración →</a>
      <p style="font-size:.72rem;color:#6B6B60;margin-top:1rem;">Solo te llevará 1 minuto. Tu opinión ayuda a otros compradores.</p>
    </div>
    <p style="font-size:.72rem;color:#6B6B60;margin-top:1rem;">
      Si no realizaste este pedido, ignora este email.
      El enlace caduca en 30 días.
    </p>
  `);

  await transporter.sendMail({
    from:    process.env.EMAIL_FROM,
    to:      order.customer_email,
    subject: `¿Qué te pareció tu pedido? Cuéntanos 🏖 — ARENA Store`,
    html,
  });
}

module.exports = { sendOrderConfirmation, sendAdminNotification, sendNewsletterWelcome, sendReviewRequest };
