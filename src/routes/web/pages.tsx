import { raw } from 'kilatjs/jsx';
import { createRouter, getCookie, renderHtml, setCookie } from '../../lib/kilat';
import {
  and,
  carts,
  comments,
  contents,
  coupons,
  createDb,
  desc,
  eq,
  forms,
  menus,
  orderItems,
  orders,
  products,
  productVariants,
  redirects,
  seoMeta,
  siteOptions,
  sites,
  sql,
} from '../../db';
import type { Env } from '../../env';
import { renderBuilderToHtml } from '../../modules/builder';
import {
  calculateCartTotals,
  createGatewaySession,
  formatCents,
  type CartLineItem,
  type CouponSpec,
  type PaymentGateway,
} from '../../modules/commerce';
import { generateId, sha256Hex, type MenuItemNode } from '../../modules/core';
import { renderFormHtml, type FormField, type FormSettings } from '../../modules/forms';
import {
  buildArticleSchema,
  buildBreadcrumbSchema,
  buildOrganizationSchema,
  buildProductSchema,
  buildSeoMeta,
  buildWebSiteSchema,
} from '../../modules/seo';
import { Layout } from '../../views/Layout';

export const webRoutes = createRouter();

async function loadSiteContext(env: Env, siteId: string) {
  const db = createDb(env.DB);
  const [siteRow] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
  const [menuRow] = await db
    .select()
    .from(menus)
    .where(and(eq(menus.siteId, siteId), eq(menus.location, 'primary')))
    .limit(1);
  const [themeOpt] = await db
    .select()
    .from(siteOptions)
    .where(and(eq(siteOptions.siteId, siteId), eq(siteOptions.key, 'active_theme')))
    .limit(1);

  return {
    siteName: siteRow?.name ?? 'WordPress Clone',
    menuItems: menuRow ? (JSON.parse(menuRow.itemsJson) as MenuItemNode[]) : [],
    themeId: themeOpt ? String(JSON.parse(themeOpt.valueJson)) : 'twentytwentyfive',
  };
}

// -----------------------------------------------------------------------------
// 1. Homepage + FTS5 Search
// -----------------------------------------------------------------------------

webRoutes.get('/', async (c) => {
  const siteId = c.state.siteId as string;
  const q = c.req.query('q')?.trim() ?? '';
  const db = createDb(c.env.DB);
  const ctx = await loadSiteContext(c.env, siteId);

  let posts: Array<typeof contents.$inferSelect> = [];
  if (q) {
    const ftsQuery = q
      .replace(/[^\w\s-]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w: string) => `"${w}"*`)
      .join(' ');
    if (ftsQuery) {
      posts = (await db.all(sql`
        SELECT c.* FROM contents_fts f
        INNER JOIN contents c ON c.id = f.content_id
        WHERE f.site_id = ${siteId} AND contents_fts MATCH ${ftsQuery} AND c.status = 'published'
        ORDER BY c.published_at DESC LIMIT 20
      `)) as Array<typeof contents.$inferSelect>;
    }
  } else {
    posts = await db
      .select()
      .from(contents)
      .where(and(eq(contents.siteId, siteId), eq(contents.type, 'post'), eq(contents.status, 'published')))
      .orderBy(desc(contents.publishedAt))
      .limit(20);
  }

  const origin = new URL(c.req.url).origin;
  const seo = buildSeoMeta({
    title: q ? `Search: ${q}` : 'Home',
    siteName: ctx.siteName,
    description: `Latest posts from ${ctx.siteName}`,
    canonicalUrl: origin,
  });

  return renderHtml(c, 
    <Layout
      seo={seo}
      siteName={ctx.siteName}
      themeId={ctx.themeId}
      menuItems={ctx.menuItems}
      jsonLd={[
        buildOrganizationSchema({ name: ctx.siteName, url: origin }),
        buildWebSiteSchema({ name: ctx.siteName, url: origin }),
      ]}
    >
      <section style="margin-bottom:2rem;">
        <h1 style="margin:0 0 0.5rem;font-size:2rem;">
          {q ? `Search results for "${q}"` : ctx.siteName}
        </h1>
        <p style="opacity:0.75;margin:0;">
          Full Hono Edge SSR on Cloudflare Workers, D1 FTS5, and zero-JS Page Builder output.
        </p>
      </section>

      {posts.length === 0 ? (
        <div class="wpc-card">
          <p style="margin:0;">
            {q
              ? 'No matching posts found.'
              : 'No published posts yet. Create your first post in /admin/!'}
          </p>
        </div>
      ) : (
        <div style="display:grid;gap:1.25rem;">
          {posts.map((post) => (
            <article class="wpc-card">
              <h2 style="margin:0 0 0.5rem;font-size:1.35rem;">
                <a href={`/${post.slug}`} style="text-decoration:none;">
                  {post.title}
                </a>
              </h2>
              {post.excerpt && <p style="margin:0 0 0.75rem;opacity:0.8;">{post.excerpt}</p>}
              <a href={`/${post.slug}`} style="font-size:0.875rem;font-weight:600;">
                Read more →
              </a>
            </article>
          ))}
        </div>
      )}
    </Layout>,
  );
});

// -----------------------------------------------------------------------------
// 2. WooCommerce Storefront (/shop, /product/:slug, /cart, /my-account)
// -----------------------------------------------------------------------------

webRoutes.get('/shop', async (c) => {
  const siteId = c.state.siteId as string;
  const db = createDb(c.env.DB);
  const ctx = await loadSiteContext(c.env, siteId);
  const items = await db
    .select()
    .from(products)
    .where(and(eq(products.siteId, siteId), eq(products.status, 'published')))
    .orderBy(desc(products.createdAt));

  const seo = buildSeoMeta({ title: 'Shop', siteName: ctx.siteName });
  return renderHtml(c, 
    <Layout seo={seo} siteName={ctx.siteName} themeId={ctx.themeId} menuItems={ctx.menuItems}>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem;">
        <h1 style="margin:0;">Shop</h1>
        <a href="/cart" style="font-weight:600;text-decoration:none;">
          View Cart →
        </a>
      </div>
      {items.length === 0 ? (
        <p>No products published yet. Add products in WP Admin → WooCommerce.</p>
      ) : (
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:1.25rem;">
          {items.map((p) => (
            <article class="wpc-card">
              {p.featuredImageUrl && (
                <img
                  src={p.featuredImageUrl}
                  alt={p.name}
                  style="width:100%;height:160px;object-fit:cover;border-radius:8px;margin-bottom:0.75rem;"
                />
              )}
              <h2 style="margin:0 0 0.4rem;font-size:1.15rem;">
                <a href={`/product/${p.slug}`} style="text-decoration:none;">
                  {p.name}
                </a>
              </h2>
              <div style="font-weight:700;margin-bottom:0.5rem;">{formatCents(p.priceCents)}</div>
              <a href={`/product/${p.slug}`} style="font-size:0.875rem;font-weight:600;">
                View Product →
              </a>
            </article>
          ))}
        </div>
      )}
    </Layout>,
  );
});

webRoutes.all('/product/:slug', async (c) => {
  const siteId = c.state.siteId as string;
  const slug = c.req.param('slug') ?? '';
  const db = createDb(c.env.DB);
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.siteId, siteId), eq(products.slug, slug)))
    .limit(1);

  if (c.req.method === 'POST' && product) {
    const fd = await c.req.formData();
    const variantId = String(fd.get('variantId') ?? '') || null;
    const qty = Math.max(1, Number(fd.get('quantity') ?? 1));
    let cartId = getCookie(c, 'wpc_cart_id');
    if (!cartId) {
      cartId = generateId();
      setCookie(c, 'wpc_cart_id', cartId, { path: '/', maxAge: 60 * 60 * 24 * 7 });
    }

    let unitPriceCents = product.salePriceCents ?? product.priceCents;
    let name = product.name;
    let sku = product.sku;
    if (variantId) {
      const [v] = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, variantId))
        .limit(1);
      if (v) {
        unitPriceCents = v.priceCents;
        name = `${product.name} (${v.name})`;
        sku = v.sku || product.sku;
      }
    }

    const [existing] = await db.select().from(carts).where(eq(carts.id, cartId)).limit(1);
    const items: CartLineItem[] = existing ? (JSON.parse(existing.itemsJson) as CartLineItem[]) : [];
    const idx = items.findIndex(
      (i) => i.productId === product.id && (i.variantId ?? null) === variantId,
    );
    if (idx >= 0 && items[idx]) items[idx].quantity += qty;
    else items.push({ productId: product.id, variantId, name, sku, quantity: qty, unitPriceCents });

    const now = Date.now();
    await db
      .insert(carts)
      .values({ id: cartId, siteId, itemsJson: JSON.stringify(items), updatedAt: now })
      .onConflictDoUpdate({
        target: carts.id,
        set: { itemsJson: JSON.stringify(items), updatedAt: now },
      });

    return c.redirect('/cart', 303);
  }

  const ctx = await loadSiteContext(c.env, siteId);
  const variants = product
    ? await db.select().from(productVariants).where(eq(productVariants.productId, product.id))
    : [];

  const pageUrl = new URL(c.req.url).href;
  const seo = buildSeoMeta({
    title: product?.name ?? 'Product Not Found',
    siteName: ctx.siteName,
    description: product?.description,
    canonicalUrl: pageUrl,
  });

  if (!product) c.status(404);
  return renderHtml(c, 
    <Layout
      seo={seo}
      siteName={ctx.siteName}
      themeId={ctx.themeId}
      menuItems={ctx.menuItems}
      jsonLd={
        product
          ? [
              buildProductSchema({
                name: product.name,
                description: product.description,
                sku: product.sku,
                priceCents: product.priceCents,
                inStock: product.productType === 'digital' || product.stockQty > 0,
                imageUrl: product.featuredImageUrl || undefined,
                url: pageUrl,
              }),
            ]
          : []
      }
    >
      {!product ? (
        <div>
          <h1>Product Not Found</h1>
          <a href="/shop">← Back to Shop</a>
        </div>
      ) : (
        <div style="display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));">
          <div>
            {product.featuredImageUrl ? (
              <img src={product.featuredImageUrl} alt={product.name} style="width:100%;border-radius:12px;" />
            ) : (
              <div style="height:260px;border-radius:12px;border:1px dashed #cbd5e1;display:grid;place-items:center;">
                No Image
              </div>
            )}
          </div>
          <div>
            <h1 style="margin:0 0 0.5rem;">{product.name}</h1>
            <p style="margin-bottom:1.5rem;">{product.description}</p>
            <div
              x-data={`wpcProductBuy(${JSON.stringify({
                productId: product.id,
                basePriceCents: product.priceCents,
                variants: variants.map((v) => ({
                  id: v.id,
                  name: v.name,
                  priceCents: v.priceCents,
                  stockQty: v.stockQty,
                })),
              })})`}
            >
              <div
                style="font-size:1.5rem;font-weight:700;margin-bottom:1rem;"
                x-text="priceLabel"
              >
                {formatCents(product.priceCents)}
              </div>
              <form
                method="post"
                x-on:submit="submit($event)"
                style="display:grid;gap:0.75rem;max-width:320px;"
              >
                {variants.length > 0 && (
                  <select
                    name="variantId"
                    x-model="variantId"
                    required
                    style="padding:0.55rem;border-radius:6px;border:1px solid #cbd5e1;"
                  >
                    {variants.map((v) => (
                      <option value={v.id}>
                        {v.name} — {formatCents(v.priceCents)} ({v.stockQty} in stock)
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="number"
                  name="quantity"
                  x-model="quantity"
                  value="1"
                  min="1"
                  style="padding:0.55rem;border-radius:6px;border:1px solid #cbd5e1;"
                />
                <button
                  type="submit"
                  x-bind:disabled="adding"
                  x-text="adding ? 'Adding...' : 'Add to Cart'"
                  style="padding:0.7rem 1.25rem;border:0;border-radius:8px;background:#2271b1;color:#fff;font-weight:600;cursor:pointer;"
                >
                  Add to Cart
                </button>
                <div
                  x-show="added"
                  style="display:none;font-size:0.85rem;color:#15803d;font-weight:600;"
                >
                  Added to cart! <a href="/cart">View Cart →</a>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </Layout>,
  );
});

webRoutes.all('/cart', async (c) => {
  const siteId = c.state.siteId as string;
  const cartId = getCookie(c, 'wpc_cart_id') ?? 'guest';
  const db = createDb(c.env.DB);
  let notice = '';

  if (c.req.method === 'POST') {
    const fd = await c.req.formData();
    const action = String(fd.get('_action') ?? '');
    if (action === 'coupon') {
      const code = String(fd.get('code') ?? '').trim().toUpperCase();
      const [cp] = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.siteId, siteId), eq(coupons.code, code)))
        .limit(1);
      if (cp) {
        await db.update(carts).set({ couponCode: code, updatedAt: Date.now() }).where(eq(carts.id, cartId));
        notice = `Coupon "${code}" applied!`;
      } else {
        notice = 'Invalid coupon code.';
      }
    } else if (action === 'checkout') {
      const customerName = String(fd.get('customerName') ?? '').trim();
      const customerEmail = String(fd.get('customerEmail') ?? '').trim().toLowerCase();
      const paymentGateway = String(fd.get('paymentGateway') ?? 'manual') as PaymentGateway;
      const [cart] = await db.select().from(carts).where(eq(carts.id, cartId)).limit(1);
      const items = cart ? (JSON.parse(cart.itemsJson) as CartLineItem[]) : [];

      if (items.length > 0 && customerName && customerEmail) {
        let couponSpec: CouponSpec | null = null;
        if (cart?.couponCode) {
          const [cp] = await db
            .select()
            .from(coupons)
            .where(and(eq(coupons.siteId, siteId), eq(coupons.code, cart.couponCode)))
            .limit(1);
          if (cp) couponSpec = { code: cp.code, discountType: cp.discountType, amount: cp.amount, minOrderCents: cp.minOrderCents };
        }
        const totals = calculateCartTotals(items, couponSpec, 10, 500);
        const orderId = generateId();
        const orderNumber = `WPC-${Date.now().toString().slice(-6)}-${orderId.slice(-4).toUpperCase()}`;
        const origin = new URL(c.req.url).origin;
        const session = await createGatewaySession(paymentGateway, {
          orderId,
          orderNumber,
          amountCents: totals.totalCents,
          currency: 'USD',
          customerEmail,
          successUrl: `${origin}/my-account?email=${encodeURIComponent(customerEmail)}&order=${orderNumber}`,
          cancelUrl: `${origin}/cart`,
        });
        const now = Date.now();
        await db.insert(orders).values({
          id: orderId,
          siteId,
          orderNumber,
          customerEmail,
          customerName,
          subtotalCents: totals.subtotalCents,
          discountCents: totals.discountCents,
          taxCents: totals.taxCents,
          shippingCents: totals.shippingCents,
          totalCents: totals.totalCents,
          paymentGateway,
          paymentRef: session.paymentRef,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(orderItems).values(
          items.map((item) => ({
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
        await db.delete(carts).where(eq(carts.id, cartId));
        return c.redirect(`/my-account?email=${encodeURIComponent(customerEmail)}&order=${orderNumber}`, 303);
      }
    }
  }

  const ctx = await loadSiteContext(c.env, siteId);
  const [cart] = await db.select().from(carts).where(eq(carts.id, cartId)).limit(1);
  const items = cart ? (JSON.parse(cart.itemsJson) as CartLineItem[]) : [];
  let couponSpec: CouponSpec | null = null;
  if (cart?.couponCode) {
    const [cp] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.siteId, siteId), eq(coupons.code, cart.couponCode)))
      .limit(1);
    if (cp) couponSpec = { code: cp.code, discountType: cp.discountType, amount: cp.amount, minOrderCents: cp.minOrderCents };
  }
  const totals = calculateCartTotals(items, couponSpec, 10, items.length > 0 ? 500 : 0);
  const seo = buildSeoMeta({ title: 'Cart & Checkout', siteName: ctx.siteName, robots: 'noindex,nofollow' });

  return renderHtml(c, 
    <Layout seo={seo} siteName={ctx.siteName} themeId={ctx.themeId} menuItems={ctx.menuItems}>
      <h1>Cart & Checkout</h1>
      {notice && <p style="padding:0.75rem;border-radius:8px;background:#fef3c7;color:#92400e;">{notice}</p>}
      {items.length === 0 ? (
        <p>
          Your cart is empty. <a href="/shop">Continue shopping →</a>
        </p>
      ) : (
        <div style="display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));">
          <div>
            <h2>Items</h2>
            <div style="display:grid;gap:0.75rem;">
              {items.map((item) => (
                <div class="wpc-card" style="display:flex;justify-content:space-between;padding:0.85rem;">
                  <span>
                    {item.name} × {item.quantity}
                  </span>
                  <strong>{formatCents(item.unitPriceCents * item.quantity)}</strong>
                </div>
              ))}
            </div>
            <form method="post" style="display:flex;gap:0.5rem;margin-top:1rem;">
              <input type="hidden" name="_action" value="coupon" />
              <input type="text" name="code" placeholder="Coupon code" style="padding:0.5rem;border:1px solid #cbd5e1;border-radius:6px;" />
              <button type="submit" style="padding:0.5rem 1rem;border-radius:6px;border:1px solid #2271b1;background:#fff;color:#2271b1;">
                Apply Coupon
              </button>
            </form>
            <div style="margin-top:1.25rem;padding-top:1rem;font-size:0.95rem;">
              <div>Subtotal: {formatCents(totals.subtotalCents)}</div>
              <div>Discount: -{formatCents(totals.discountCents)}</div>
              <div>Shipping: {formatCents(totals.shippingCents)}</div>
              <div>Tax (10%): {formatCents(totals.taxCents)}</div>
              <div style="font-size:1.2rem;font-weight:700;margin-top:0.4rem;">
                Total: {formatCents(totals.totalCents)}
              </div>
            </div>
          </div>
          <div>
            <h2>Checkout</h2>
            <form method="post" style="display:grid;gap:0.75rem;">
              <input type="hidden" name="_action" value="checkout" />
              <input type="text" name="customerName" required placeholder="Full Name" style="padding:0.6rem;border:1px solid #cbd5e1;border-radius:6px;" />
              <input type="email" name="customerEmail" required placeholder="Email Address" style="padding:0.6rem;border:1px solid #cbd5e1;border-radius:6px;" />
              <select name="paymentGateway" style="padding:0.6rem;border:1px solid #cbd5e1;border-radius:6px;">
                <option value="manual">Manual / Sandbox Payment</option>
                <option value="stripe">Stripe</option>
                <option value="midtrans">Midtrans</option>
                <option value="xendit">Xendit</option>
              </select>
              <button type="submit" style="padding:0.75rem 1.25rem;border:0;border-radius:8px;background:#2271b1;color:#fff;font-weight:600;cursor:pointer;">
                Place Order
              </button>
            </form>
          </div>
        </div>
      )}
    </Layout>,
  );
});

webRoutes.get('/my-account', async (c) => {
  const siteId = c.state.siteId as string;
  const email = c.req.query('email')?.trim().toLowerCase() ?? '';
  const orderHighlight = c.req.query('order') ?? '';
  const db = createDb(c.env.DB);
  const ctx = await loadSiteContext(c.env, siteId);

  const orderRows = email
    ? await db
        .select()
        .from(orders)
        .where(and(eq(orders.siteId, siteId), eq(orders.customerEmail, email)))
        .orderBy(desc(orders.createdAt))
    : [];

  const seo = buildSeoMeta({ title: 'My Account', siteName: ctx.siteName, robots: 'noindex,nofollow' });
  return renderHtml(c, 
    <Layout seo={seo} siteName={ctx.siteName} themeId={ctx.themeId} menuItems={ctx.menuItems}>
      <h1>My Account — Orders</h1>
      {orderHighlight && (
        <div style="padding:0.85rem 1rem;border-radius:8px;background:#dcfce7;color:#166534;margin-bottom:1rem;">
          Order <strong>{orderHighlight}</strong> has been placed!
        </div>
      )}
      <form method="get" style="display:flex;gap:0.5rem;margin-bottom:1.5rem;max-width:420px;">
        <input type="email" name="email" value={email} required placeholder="Enter your order email..." style="flex:1;padding:0.55rem;border:1px solid #cbd5e1;border-radius:6px;" />
        <button type="submit" style="padding:0.55rem 1rem;border:0;border-radius:6px;background:#2271b1;color:#fff;font-weight:600;">
          Lookup Orders
        </button>
      </form>
      <div style="display:grid;gap:0.75rem;">
        {orderRows.map((o) => (
          <div class="wpc-card" style="display:flex;justify-content:space-between;padding:1rem;">
            <div>
              <strong>{o.orderNumber}</strong>
              <div style="font-size:0.85rem;opacity:0.7;">{new Date(o.createdAt).toLocaleString()}</div>
            </div>
            <div style="text-align:right;">
              <strong>{formatCents(o.totalCents)}</strong>
              <div style="font-size:0.85rem;text-transform:uppercase;">{o.status}</div>
            </div>
          </div>
        ))}
      </div>
    </Layout>,
  );
});

// -----------------------------------------------------------------------------
// 3. Catch-All Permalink SSR + 301 Redirects + Forms + Comments
// -----------------------------------------------------------------------------

webRoutes.all('/*', async (c) => {
  const siteId = c.state.siteId as string;
  const url = new URL(c.req.url);
  const rawPath = url.pathname;
  const db = createDb(c.env.DB);

  // 1. KV / D1 Redirect Lookup
  const cachedRedir = await c.env.KV.get(`redirect:${siteId}:${rawPath}`);
  if (cachedRedir) {
    const parsed = JSON.parse(cachedRedir) as { targetUrl: string; statusCode: number };
    return c.redirect(parsed.targetUrl, parsed.statusCode as 301 | 302);
  }
  const [redirRow] = await db
    .select()
    .from(redirects)
    .where(and(eq(redirects.siteId, siteId), eq(redirects.sourcePath, rawPath)))
    .limit(1);
  if (redirRow) {
    return c.redirect(redirRow.targetUrl, redirRow.statusCode as 301 | 302);
  }

  // 2. Comment submission
  let commentNotice = '';
  if (c.req.method === 'POST') {
    const fd = await c.req.formData();
    const contentId = String(fd.get('contentId') ?? '');
    const authorName = String(fd.get('authorName') ?? '').trim();
    const authorEmail = String(fd.get('authorEmail') ?? '').trim().toLowerCase();
    const body = String(fd.get('body') ?? '').trim();
    if (contentId && authorName && authorEmail && body) {
      await db.insert(comments).values({
        id: generateId(),
        contentId,
        authorName,
        authorEmail,
        body,
        status: 'pending',
        ipHash: await sha256Hex(c.req.header('CF-Connecting-IP') ?? '127.0.0.1'),
        createdAt: Date.now(),
      });
      commentNotice = 'Comment submitted and awaiting moderation.';
    }
  }

  // 3. Resolve slug
  const segments = rawPath.split('/').filter(Boolean);
  const slug = segments[segments.length - 1] ?? '';
  const [item] = slug
    ? await db
        .select()
        .from(contents)
        .where(and(eq(contents.siteId, siteId), eq(contents.slug, slug), eq(contents.status, 'published')))
        .limit(1)
    : [];

  const ctx = await loadSiteContext(c.env, siteId);

  if (!item) {
    c.status(404);
    const seo404 = buildSeoMeta({ title: 'Page Not Found', siteName: ctx.siteName, robots: 'noindex,nofollow' });
    return renderHtml(c, 
      <Layout seo={seo404} siteName={ctx.siteName} themeId={ctx.themeId} menuItems={ctx.menuItems}>
        <div style="padding:3rem 0;text-align:center;">
          <h1 style="font-size:2.5rem;margin-bottom:0.5rem;">404 — Not Found</h1>
          <p style="opacity:0.75;">The page you are looking for does not exist.</p>
          <a href="/">← Back to Home</a>
        </div>
      </Layout>,
    );
  }

  const [seoRow] = await db.select().from(seoMeta).where(eq(seoMeta.contentId, item.id)).limit(1);
  const recentPosts = await db
    .select({ id: contents.id, title: contents.title, slug: contents.slug, excerpt: contents.excerpt, publishedAt: contents.publishedAt })
    .from(contents)
    .where(and(eq(contents.siteId, siteId), eq(contents.type, 'post'), eq(contents.status, 'published')))
    .orderBy(desc(contents.publishedAt))
    .limit(6);

  let renderedHtml =
    item.editorMode === 'builder' && item.builderJson
      ? renderBuilderToHtml(item.builderJson, { posts: recentPosts })
      : item.bodyHtml;

  // Resolve [form id="..."] shortcodes
  const formMatches = [...renderedHtml.matchAll(/\[form\s+id=["']([^"']+)["']\s*\]/g)];
  if (formMatches.length > 0) {
    const formSlugs = Array.from(new Set(formMatches.map((m) => m[1]).filter(Boolean))) as string[];
    const formMap = new Map<string, ReturnType<typeof renderFormHtml>>();
    for (const fSlug of formSlugs) {
      const [fRow] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.siteId, siteId), eq(forms.slug, fSlug)))
        .limit(1);
      if (fRow) {
        formMap.set(
          fSlug,
          renderFormHtml(
            {
              id: fRow.id,
              slug: fRow.slug,
              title: fRow.title,
              fields: JSON.parse(fRow.fieldsJson) as FormField[],
              settings: JSON.parse(fRow.settingsJson) as FormSettings,
            },
            { turnstileSiteKey: c.env.TURNSTILE_SITE_KEY, redirectUrl: rawPath },
          ),
        );
      }
    }
    renderedHtml = renderedHtml.replace(
      /(?:<div[^>]*class="wpc-form-embed"[^>]*>)?\[form\s+id=["']([^"']+)["']\s*\](?:<\/div>)?/g,
      (_full, fSlug: string) => formMap.get(fSlug) ?? `<p><em>Form "${fSlug}" not found.</em></p>`,
    );
  }

  const approvedComments =
    item.type === 'post'
      ? await db
          .select()
          .from(comments)
          .where(and(eq(comments.contentId, item.id), eq(comments.status, 'approved')))
          .orderBy(desc(comments.createdAt))
      : [];

  const seo = buildSeoMeta({
    title: item.title,
    siteName: ctx.siteName,
    titleTemplate: seoRow?.titleTemplate,
    description: seoRow?.metaDescription || item.excerpt,
    canonicalUrl: seoRow?.canonicalUrl || url.href,
    robots: seoRow?.robots,
    ogTitle: seoRow?.ogTitle,
    ogDescription: seoRow?.ogDescription,
    twitterCard: seoRow?.twitterCard,
  });

  return renderHtml(c, 
    <Layout
      seo={seo}
      siteName={ctx.siteName}
      themeId={ctx.themeId}
      menuItems={ctx.menuItems}
      jsonLd={[
        buildArticleSchema({
          headline: item.title,
          description: item.excerpt,
          url: url.href,
          datePublished: item.publishedAt ? new Date(item.publishedAt).toISOString() : undefined,
          dateModified: new Date(item.updatedAt).toISOString(),
          publisherName: ctx.siteName,
        }),
        buildBreadcrumbSchema([
          { name: 'Home', url: `${url.origin}/` },
          { name: item.title, url: url.href },
        ]),
      ]}
    >
      <article>
        {url.searchParams.get('submitted') === '1' && (
          <div style="padding:0.75rem 1rem;border-radius:8px;background:#dcfce7;color:#166534;margin-bottom:1rem;font-weight:600;">
            Form submitted successfully!
          </div>
        )}
        {item.editorMode !== 'builder' && (
          <header style="margin-bottom:2rem;">
            <h1 style="margin:0 0 0.5rem;font-size:2.25rem;line-height:1.2;">{item.title}</h1>
            {item.publishedAt && (
              <time style="opacity:0.65;font-size:0.875rem;">
                {new Date(item.publishedAt).toLocaleDateString()}
              </time>
            )}
          </header>
        )}
        <div>{raw(renderedHtml)}</div>

        {item.type === 'post' && (
          <section style="margin-top:3rem;padding-top:2rem;border-top:1px solid #cbd5e1;">
            <h2 style="font-size:1.25rem;margin-bottom:1rem;">
              Comments ({approvedComments.length})
            </h2>
            {commentNotice && (
              <p style="padding:0.75rem 1rem;border-radius:8px;background:#dcfce7;color:#166534;">
                {commentNotice}
              </p>
            )}
            <div style="display:grid;gap:0.75rem;margin-bottom:1.5rem;">
              {approvedComments.map((cmt) => (
                <div class="wpc-card" style="padding:1rem;">
                  <div style="font-weight:600;font-size:0.9rem;">{cmt.authorName}</div>
                  <p style="margin:0.35rem 0 0;font-size:0.92rem;">{cmt.body}</p>
                </div>
              ))}
            </div>
            <form method="post" style="display:grid;gap:0.75rem;max-width:480px;">
              <input type="hidden" name="contentId" value={item.id} />
              <input type="text" name="authorName" required placeholder="Your Name" style="padding:0.6rem;border-radius:8px;border:1px solid #cbd5e1;" />
              <input type="email" name="authorEmail" required placeholder="Your Email" style="padding:0.6rem;border-radius:8px;border:1px solid #cbd5e1;" />
              <textarea name="body" required rows={3} placeholder="Write a comment..." style="padding:0.6rem;border-radius:8px;border:1px solid #cbd5e1;" />
              <button type="submit" style="padding:0.65rem 1.25rem;border-radius:8px;border:0;background:#2271b1;color:#fff;font-weight:600;cursor:pointer;width:fit-content;">
                Post Comment
              </button>
            </form>
          </section>
        )}
      </article>
    </Layout>,
  );
});
