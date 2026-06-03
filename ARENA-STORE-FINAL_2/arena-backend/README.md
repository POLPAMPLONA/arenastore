# 🏖 ARENA Store — Guía de despliegue completa

## Estructura del proyecto

```
arena-backend/
├── server.js              ← Punto de entrada del servidor
├── package.json
├── .env.example           ← Copia esto como .env y rellénalo
├── .gitignore
├── routes/
│   ├── products.js        ← API de productos
│   ├── orders.js          ← API de pedidos + Stripe
│   └── newsletter.js      ← API de suscripciones
├── db/
│   ├── index.js           ← Conexión a PostgreSQL
│   └── setup.js           ← Crea las tablas (ejecutar una vez)
├── emails/
│   └── index.js           ← Plantillas de email
└── public/
    ├── index.html         ← La tienda (frontend)
    └── img/               ← ← ← TUS FOTOS VAN AQUÍ
        ├── silla.jpg
        ├── gafas.jpg
        ├── flotador.jpg
        ├── sombrilla.jpg
        ├── bolso.jpg
        └── og-cover.jpg
```

---

## ✅ LO QUE YA ESTÁ HECHO (no toques nada)

- Frontend completo con carrito, checkout, filtros, cookies RGPD
- Backend Node.js + Express con todas las rutas
- Integración Stripe Checkout (pagos reales con tarjeta)
- Base de datos PostgreSQL con productos, pedidos, newsletter
- Emails automáticos al comprador y a ti con cada pedido
- Email de bienvenida con descuento para newsletter
- Control de stock (descuenta automáticamente al pagar)
- Seguridad: rate limiting, CORS, headers de seguridad
- Detección automática de vuelta desde Stripe

---

## 📋 LO QUE TÚ TIENES QUE HACER (paso a paso)

---

### PASO 1 — Crear cuenta en Stripe (15 min)

1. Ve a **https://stripe.com** y crea una cuenta
2. Completa la verificación de identidad y datos bancarios (necesario para cobrar de verdad)
3. Ve a **Developers → API keys**
4. Copia la **Secret key** (empieza por `sk_live_...` en producción, `sk_test_...` en pruebas)
5. Guárdala, la necesitarás en el Paso 4

---

### PASO 2 — Crear cuenta en Railway (10 min)

1. Ve a **https://railway.app** y crea cuenta (puedes usar GitHub)
2. Crea un **New Project**
3. Elige **"Deploy from GitHub repo"** → conecta tu GitHub y sube esta carpeta
   - O elige **"Empty project"** y despliega con la CLI (ver más abajo)

Opción B — Con GitHub (la mejor a largo plazo)

Descarga GitHub Desktop — es gratuito y sin línea de comandos: https://desktop.github.com
Instálalo y crea una cuenta en github.com
En GitHub Desktop → "Add existing repository" → selecciona la carpeta arena-backend que extrajiste del ZIP
Haz clic en "Publish repository"
En Railway conectas ese repositorio y cada vez que yo te dé un ZIP nuevo, sustituyes los archivos y en GitHub Desktop das a "Commit" y "Push" — Railway lo despliega solo en segundos
---

### PASO 3 — Crear la base de datos en Railway (5 min)

1. En tu proyecto de Railway, haz clic en **"+ New"**
2. Elige **"Database" → "PostgreSQL"**
3. Railway crea la base de datos automáticamente
4. Haz clic en la base de datos → pestaña **"Variables"**
5. Copia el valor de **`DATABASE_URL`** — lo necesitarás en el Paso 4

---

### PASO 4 — Configurar las variables de entorno en Railway (10 min)

En tu servicio Node.js de Railway → pestaña **"Variables"**, añade estas:

```
DATABASE_URL        = (la que copiaste en el Paso 3, Railway puede autorellenar esto)
STRIPE_SECRET_KEY   = sk_live_XXXX  (o sk_test_XXXX para pruebas)
STRIPE_WEBHOOK_SECRET = whsec_XXXX  (lo obtienes en el Paso 5)
EMAIL_HOST          = smtp.gmail.com
EMAIL_PORT          = 587
EMAIL_USER          = hola@arenastore.es
EMAIL_PASS          = xxxx xxxx xxxx xxxx  (ver nota Gmail abajo)
EMAIL_FROM          = ARENA Store <hola@arenastore.es>
STORE_NAME          = ARENA Store
STORE_URL           = https://arenastore.es  (tu dominio cuando lo tengas)
ADMIN_EMAIL         = hola@arenastore.es
NODE_ENV            = production
```

**Nota sobre Gmail**: No uses tu contraseña normal.
Ve a tu cuenta Google → Seguridad → Verificación en dos pasos (actívala) → Contraseñas de aplicación → Genera una para "Correo". Eso es el `EMAIL_PASS`.

---

### PASO 5 — Configurar Stripe Webhook (10 min)

El webhook es lo que avisa a tu servidor cuando alguien paga de verdad.

1. En Stripe → **Developers → Webhooks → "Add endpoint"**
2. URL del endpoint: `https://TU-APP.railway.app/api/orders/webhook`
3. Eventos a escuchar: selecciona `checkout.session.completed`
4. Haz clic en **"Add endpoint"**
5. Copia el **"Signing secret"** (empieza por `whsec_...`)
6. Pégalo como `STRIPE_WEBHOOK_SECRET` en Railway (Paso 4)

---

### PASO 6 — Inicializar la base de datos (2 min)

Una vez Railway tenga el código y las variables, abre la terminal de Railway o ejecuta:

```bash
# En la terminal de Railway (pestaña "Shell" en tu servicio):
node db/setup.js
```

Esto crea todas las tablas y añade los productos iniciales.

---

### PASO 7 — Subir tus fotos (5 min)

Copia tus imágenes a la carpeta `public/img/` con estos nombres exactos:
- `silla.jpg`
- `gafas.jpg`
- `flotador.jpg`
- `sombrilla.jpg`
- `bolso.jpg`
- `og-cover.jpg` (imagen 1200×630px para compartir en redes)

Recomendado: JPEG, máximo 200KB cada una. Usa https://squoosh.app para comprimir.

---

### PASO 8 — Dominio (opcional pero recomendado)

1. Compra tu dominio .es en **Namecheap** o **Dinahosting** (~10-15€/año)
2. En Railway → tu servicio → pestaña **"Settings" → "Domains"**
3. Añade tu dominio personalizado
4. Railway te da los DNS records que tienes que poner en tu registrador de dominios
5. Actualiza `STORE_URL` en las variables de entorno con tu dominio real

---

### PASO 9 — Enlace TikTok

Abre `public/index.html`, busca `arena.store25` y actualiza el enlace:

```html
<a class="soc" href="https://tiktok.com/@arena.store25" title="TikTok" aria-label="TikTok">TK</a>
```

---

## 🧪 PROBAR ANTES DE LANZAR

**Stripe en modo test**: usa la tarjeta `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVV.

1. Añade productos al carrito
2. Completa el checkout
3. Paga con la tarjeta de test
4. Comprueba que:
   - Te llega email de confirmación a ti
   - Le llega email de confirmación al comprador
   - El pedido aparece en tu base de datos

Para ver los pedidos en la DB, en Railway → pestaña "Data":
```sql
SELECT * FROM orders ORDER BY created_at DESC;
```

---

## 📱 TIKTOK — Tips para @arena.store25

Ya que tienes TikTok, aquí van algunas ideas de contenido para impulsar la tienda:

- **Unboxing** de tus propios productos
- **"Lo que llevo a la playa"** mostrando tus productos
- **Antes/después** de una cesta de playa completa
- **Trending sounds** con productos de playa de fondo
- **Respuestas a comentarios** sobre preguntas de tus productos

Añade siempre el link a la tienda en tu bio de TikTok.

---

## 🆘 SI ALGO FALLA

**El servidor no arranca**: revisa los logs en Railway → pestaña "Deployments"

**Error de base de datos**: comprueba que `DATABASE_URL` está bien en las variables

**Emails no llegan**: verifica la contraseña de aplicación Gmail y que el email no está en Spam

**Stripe no cobra**: asegúrate de usar claves de producción (`sk_live_`) y no de test

**Contacto de soporte Railway**: railway.app/help

---

© ARENA Store

---

## 📱 NOTIFICACIONES TELEGRAM (nuevo)

Recibirás un mensaje en tu móvil cada vez que:
- 🛒 Alguien haga un pedido (con todos los detalles)
- ⚠️ Un producto tenga 5 unidades o menos de stock
- 📧 Alguien se suscriba a la newsletter
- 📊 Resumen automático cada día a las 21:00

### Configurarlo en 5 minutos

**Paso 1 — Crear el bot:**
1. Abre Telegram y busca **@BotFather**
2. Escríbele `/newbot`
3. Ponle un nombre (ej: `ARENA Store`)
4. Ponle un username que acabe en `bot` (ej: `arenastore_bot`)
5. BotFather te dará un token — cópialo. Es tu `TELEGRAM_BOT_TOKEN`

**Paso 2 — Obtener tu Chat ID:**
1. Busca tu bot en Telegram y pulsa **Start**
2. Escríbele cualquier mensaje (ej: `hola`)
3. Ve a este enlace en el navegador (cambia TOKEN por el tuyo):
   `https://api.telegram.org/botTOKEN/getUpdates`
4. Busca el campo `"id"` dentro de `"chat"` — ese número es tu `TELEGRAM_CHAT_ID`

**Paso 3 — Añadir en Railway:**
```
TELEGRAM_BOT_TOKEN = 123456789:AAxxxxxxxx...
TELEGRAM_CHAT_ID   = 123456789
```

Listo. Desde ese momento cada pedido te llega al móvil en segundos.
