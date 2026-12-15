import { createRouter } from '../../lib/kilat';
import {
  calculateCartTotals,
  createGatewaySession,
  verifyWebhookSignature,
  type CartLineItem,
  type CouponSpec,
  type PaymentGateway,
} from '../../modules/commerce';
import { generateId, slugify } from '../../modules/core';
import {
  and,
  carts,
  coupons,
  createDb,
  desc,
  eq,
  orderItems,
  orders,
  products,
  productVariants,
  sql,
} from '../../db';
import { enqueueEmail } from '../../modules/mailer';
import { requireCap, type AuthUser } from '../../middleware/auth';

export const commerceRoutes = createRouter();

// -----------------------------------------------------------------------------
// Products & Variants
// -----------------------------------------------------------------------------

commerceRoutes.get('/products', async (c) => {
  const siteId = (c.state.siteId as string);
  const user = (c.state.user as AuthUser | null);
  const db = createDb(c.env.DB);

  const conditions = [eq(products.siteId, siteId)];
  if (!user) conditions.push(eq(products.status, 'published'));

  const list = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(desc(products.createdAt))
    .limit(100);

  const variants = await db.select().from(productVariants);
  return c.json({
    items: list.map((p) => ({
      ...p,
      variants: variants.filter((v) => v.productId === p.id),
    })),
  });
});

commerceRoutes.get('/products/:slug', async (c) => {
  const siteId = (c.state.siteId as string);
  const slug = c.req.param('slug') ?? '';
  const db = createDb(c.env.DB);

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.siteId, siteId), eq(products.slug, slug)))
    .limit(1);

  if (!product) return c.json({ error: 'Product not found' }, 404);
  const variants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, product.id));

  return c.json({ item: { ...product, variants } });
});

commerceRoutes.post('/products', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{
    name: string;
    slug?: string;
    description?: string;
    productType?: 'simple' | 'variable' | 'digital';
    sku?: string;
    priceCents: number;
    stockQty?: number;
    digitalR2Key?: string | null;
    featuredImageUrl?: string;
    variants?: Array<{ name: string; sku?: string; priceCents: number; stockQty: number }>;
  }>();

  if (!body.name?.trim()) return c.json({ error: 'name is required' }, 400);

  const db = createDb(c.env.DB);
  const id = generateId();
  const now = Date.now();
  const slug = slugify(body.slug || body.name) || `product-${id.slice(-6)}`;

  const record = {
    id,
    siteId,
    slug,
    name: body.name.trim(),
    description: body.description ?? '',
    productType: body.productType ?? 'simple',
    sku: body.sku ?? '',
    priceCents: Math.max(0, Math.round(body.priceCents ?? 0)),
    salePriceCents: null,
    stockQty: Math.max(0, Math.round(body.stockQty ?? 0)),
    manageStock: body.productType !== 'digital',
    digitalR2Key: body.digitalR2Key ?? null,
    featuredImageUrl: body.featuredImageUrl ?? '',
    status: 'published' as const,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(products).values(record);

  if (body.variants?.length) {
    await db.insert(productVariants).values(
      body.variants.map((v) => ({
        id: generateId(),
        productId: id,
        sku: v.sku ?? '',
        name: v.name,
        attributesJson: '{}',
        priceCents: Math.max(0, Math.round(v.priceCents)),
        stockQty: Math.max(0, Math.round(v.stockQty)),
      })),
    );
  }

  return c.json({ item: record }, 201);
});

commerceRoutes.delete('/products/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);
  await db.delete(products).where(and(eq(products.id, id), eq(products.siteId, siteId)));
  return c.json({ deleted: true });
});

// -----------------------------------------------------------------------------
// Coupons
// -----------------------------------------------------------------------------

commerceRoutes.get('/coupons', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const db = createDb(c.env.DB);
  const items = await db.select().from(coupons).where(eq(coupons.siteId, siteId));
  return c.json({ items });
});

commerceRoutes.post('/coupons', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{
    code: string;
    discountType?: 'percent' | 'fixed';
    amount: number;
    minOrderCents?: number;
  }>();

  if (!body.code?.trim()) return c.json({ error: 'code is required' }, 400);

  const db = createDb(c.env.DB);
  const id = generateId();
  const record = {
    id,
    siteId,
    code: body.code.trim().toUpperCase(),
    discountType: body.discountType ?? ('percent' as const),
    amount: Math.max(0, Math.round(body.amount ?? 0)),
    minOrderCents: Math.max(0, Math.round(body.minOrderCents ?? 0)),
    maxUses: null,
    usedCount: 0,
    expiresAt: null,
    createdAt: Date.now(),
  };

  await db.insert(coupons).values(record);
  return c.json({ item: record }, 201);
});

commerceRoutes.delete('/coupons/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);
  await db.delete(coupons).where(eq(coupons.id, id));
  return c.json({ deleted: true });
});

// -----------------------------------------------------------------------------
// Cart & Totals
// -----------------------------------------------------------------------------

async function computeCartResponse(
  db: ReturnType<typeof createDb>,
  siteId: string,
  cartId: string,
) {
  const [cart] = await db
    .select()
    .from(carts)
    .where(and(eq(carts.id, cartId), eq(carts.siteId, siteId)))
    .limit(1);

  if (!cart) {
    return {
      cartId,
      items: [] as CartLineItem[],
      couponCode: null as string | null,
      totals: calculateCartTotals([], null, 10, 0),
    };
  }

  const items = JSON.parse(cart.itemsJson) as CartLineItem[];
  let couponSpec: CouponSpec | null = null;
  if (cart.couponCode) {
    const [cp] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.siteId, siteId), eq(coupons.code, cart.couponCode)))
      .limit(1);
    if (cp) {
      couponSpec = {
        code: cp.code,
        discountType: cp.discountType,
        amount: cp.amount,
        minOrderCents: cp.minOrderCents,
      };
    }
  }

  const shippingCents = items.length > 0 ? 500 : 0; // $5 flat shipping
  const totals = calculateCartTotals(items, couponSpec, 10, shippingCents);
  return { cartId, items, couponCode: cart.couponCode, totals };
}

commerceRoutes.get('/cart', async (c) => {
  const siteId = (c.state.siteId as string);
  const cartId = c.req.query('cartId') || 'guest';
  const db = createDb(c.env.DB);
  return c.json(await computeCartResponse(db, siteId, cartId));
});

commerceRoutes.post('/cart/items', async (c) => {
  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{
    cartId?: string;
    productId: string;
    variantId?: string | null;
    quantity?: number;
  }>();

  const cartId = body.cartId || generateId();
  const qty = Math.max(1, Math.round(body.quantity ?? 1));
  const db = createDb(c.env.DB);

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, body.productId), eq(products.siteId, siteId)))
    .limit(1);
  if (!product) return c.json({ error: 'Product not found' }, 404);

  let unitPriceCents = product.salePriceCents ?? product.priceCents;
  let name = product.name;
  let sku = product.sku;

  if (body.variantId) {
    const [variant] = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.id, body.variantId), eq(productVariants.productId, product.id)))
      .limit(1);
    if (!variant) return c.json({ error: 'Variant not found' }, 404);
    unitPriceCents = variant.priceCents;
    name = `${product.name} (${variant.name})`;
    sku = variant.sku || product.sku;
  }

  const [existingCart] = await db
    .select()
    .from(carts)
    .where(eq(carts.id, cartId))
    .limit(1);

  const items: CartLineItem[] = existingCart
    ? (JSON.parse(existingCart.itemsJson) as CartLineItem[])
    : [];

  const matchIdx = items.findIndex(
    (i) => i.productId === product.id && (i.variantId ?? null) === (body.variantId ?? null),
  );
  if (matchIdx >= 0 && items[matchIdx]) {
    items[matchIdx].quantity += qty;
  } else {
    items.push({
      productId: product.id,
      variantId: body.variantId ?? null,
      name,
      sku,
      quantity: qty,
      unitPriceCents,
    });
  }

  const now = Date.now();
  await db
    .insert(carts)
    .values({
      id: cartId,
      siteId,
      userId: (c.state.user as AuthUser | null)?.id ?? null,
      itemsJson: JSON.stringify(items),
      couponCode: existingCart?.couponCode ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: carts.id,
      set: { itemsJson: JSON.stringify(items), updatedAt: now },
    });

  return c.json(await computeCartResponse(db, siteId, cartId), 201);
});

commerceRoutes.post('/cart/coupon', async (c) => {
  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{ cartId: string; code: string }>();
  const db = createDb(c.env.DB);
  const code = body.code.trim().toUpperCase();

  const [cp] = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.siteId, siteId), eq(coupons.code, code)))
    .limit(1);
  if (!cp) return c.json({ error: 'Invalid coupon code' }, 404);

  await db
    .update(carts)
    .set({ couponCode: code, updatedAt: Date.now() })
    .where(eq(carts.id, body.cartId));

  return c.json(await computeCartResponse(db, siteId, body.cartId));
});

// -----------------------------------------------------------------------------
// Checkout, Orders & Webhooks
// -----------------------------------------------------------------------------

commerceRoutes.post('/checkout', async (c) => {
  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{
    cartId: string;
    customerEmail: string;
    customerName: string;
    shippingAddress?: Record<string, string>;
    paymentGateway?: PaymentGateway;
  }>();

  if (!body.cartId || !body.customerEmail?.trim() || !body.customerName?.trim()) {
    return c.json({ error: 'cartId, customerEmail, and customerName are required' }, 400);
  }

  const db = createDb(c.env.DB);
  const cartState = await computeCartResponse(db, siteId, body.cartId);
  if (cartState.items.length === 0) {
    return c.json({ error: 'Cart is empty' }, 400);
  }

  const orderId = generateId();
  const orderNumber = `WPC-${Date.now().toString().slice(-6)}-${orderId.slice(-4).toUpperCase()}`;
  const now = Date.now();
  const gateway: PaymentGateway = body.paymentGateway ?? 'manual';

  const siteUrl = (c.env.SITE_URL || 'http://localhost:4321').replace(/\/$/, '');
  const session = await createGatewaySession(gateway, {
    orderId,
    orderNumber,
    amountCents: cartState.totals.totalCents,
    currency: 'USD',
    customerEmail: body.customerEmail.trim(),
    successUrl: `${siteUrl}/my-account?order=${orderNumber}`,
    cancelUrl: `${siteUrl}/cart`,
  });

  await db.insert(orders).values({
    id: orderId,
    siteId,
    orderNumber,
    userId: (c.state.user as AuthUser | null)?.id ?? null,
    customerEmail: body.customerEmail.trim().toLowerCase(),
    customerName: body.customerName.trim(),
    shippingAddressJson: JSON.stringify(body.shippingAddress ?? {}),
    subtotalCents: cartState.totals.subtotalCents,
    discountCents: cartState.totals.discountCents,
    taxCents: cartState.totals.taxCents,
    shippingCents: cartState.totals.shippingCents,
    totalCents: cartState.totals.totalCents,
    currency: 'USD',
    paymentGateway: gateway,
    paymentRef: session.paymentRef,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(orderItems).values(
    cartState.items.map((item) => ({
      id: generateId(),
      orderId,
      productId: item.productId,
      variantId: item.variantId ?? null,
      name: item.name,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      totalCents: item.unitPriceCents * item.quantity,
    })),
  );

  // Clear cart
  await db.delete(carts).where(eq(carts.id, body.cartId));

  return c.json(
    {
      orderId,
      orderNumber,
      totals: cartState.totals,
      payment: session,
    },
    201,
  );
});

/**
 * Payment gateway webhook (Stripe / Midtrans / Xendit / Sandbox):
 * verifies signature, marks order completed, decrements stock, and queues email.
 */
commerceRoutes.post('/webhooks/:gateway', async (c) => {
  const gateway = (c.req.param('gateway') ?? 'stripe') as PaymentGateway;
  const rawBody = await c.req.text();
  const signature =
    c.req.header('stripe-signature') ??
    c.req.header('x-callback-token') ??
    c.req.header('x-signature');

  const validSig = await verifyWebhookSignature(gateway, rawBody, signature, undefined);
  if (!validSig) {
    return c.json({ error: 'Invalid webhook signature' }, 401);
  }

  const payload = JSON.parse(rawBody) as {
    orderId?: string;
    orderNumber?: string;
    status?: 'processing' | 'completed' | 'cancelled' | 'refunded';
  };

  const db = createDb(c.env.DB);
  const [order] = await db
    .select()
    .from(orders)
    .where(
      payload.orderId
        ? eq(orders.id, payload.orderId)
        : eq(orders.orderNumber, payload.orderNumber ?? ''),
    )
    .limit(1);

  if (!order) return c.json({ error: 'Order not found' }, 404);

  const nextStatus = payload.status ?? 'completed';
  await db
    .update(orders)
    .set({ status: nextStatus, updatedAt: Date.now() })
    .where(eq(orders.id, order.id));

  if (nextStatus === 'completed' || nextStatus === 'processing') {
    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    for (const item of items) {
      if (item.variantId) {
        await db
          .update(productVariants)
          .set({ stockQty: sql`MAX(0, stock_qty - ${item.quantity})` })
          .where(eq(productVariants.id, item.variantId));
      } else if (item.productId) {
        await db
          .update(products)
          .set({ stockQty: sql`MAX(0, stock_qty - ${item.quantity})` })
          .where(eq(products.id, item.productId));
      }
    }

    await enqueueEmail(c.env, db, {
      siteId: order.siteId,
      to: [order.customerEmail],
      subject: `Order Confirmed: ${order.orderNumber}`,
      html: `<p>Hi ${order.customerName},</p><p>Your order <strong>${order.orderNumber}</strong> is now <strong>${nextStatus}</strong>.</p>`,
    });
  }

  return c.json({ ok: true, orderId: order.id, status: nextStatus });
});

commerceRoutes.get('/orders', async (c) => {
  const siteId = (c.state.siteId as string);
  const email = c.req.query('email')?.trim().toLowerCase();
  const user = (c.state.user as AuthUser | null);

  if (!user && !email) {
    return c.json({ error: 'Authentication or email query required' }, 401);
  }

  const db = createDb(c.env.DB);
  const conditions = [eq(orders.siteId, siteId)];
  if (email) conditions.push(eq(orders.customerEmail, email));

  const list = await db
    .select()
    .from(orders)
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt))
    .limit(100);

  return c.json({ items: list });
});

commerceRoutes.patch('/orders/:id/status', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id') ?? '';
  const body = await c.req.json<{
    status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'refunded';
  }>();
  const db = createDb(c.env.DB);
  await db
    .update(orders)
    .set({ status: body.status, updatedAt: Date.now() })
    .where(eq(orders.id, id));

  return c.json({ ok: true });
});

commerceRoutes.get('/downloads/:orderId/:productId', async (c) => {
  const orderId = c.req.param('orderId') ?? '';
  const productId = c.req.param('productId') ?? '';
  const db = createDb(c.env.DB);

  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order || (order.status !== 'completed' && order.status !== 'processing')) {
    return c.json({ error: 'Order not paid or not found' }, 403);
  }

  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product?.digitalR2Key) {
    return c.json({ error: 'Digital asset not found' }, 404);
  }

  const obj = await c.env.BUCKET.get(product.digitalR2Key);
  if (!obj) return c.json({ error: 'File missing in R2' }, 404);

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('content-disposition', `attachment; filename="${product.slug}"`);
  return new Response(obj.body, { headers });
});
