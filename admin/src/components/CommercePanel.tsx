import { useEffect, useState } from 'react';
import { Package, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface ProductRow {
  id: string;
  name: string;
  slug: string;
  productType: string;
  priceCents: number;
  stockQty: number;
  variants: Array<{ id: string; name: string; priceCents: number; stockQty: number }>;
}

interface CouponRow {
  id: string;
  code: string;
  discountType: string;
  amount: number;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  totalCents: number;
  status: string;
  createdAt: number;
}

export function CommercePanel() {
  const [tab, setTab] = useState<'products' | 'coupons' | 'orders'>('products');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);

  const [name, setName] = useState('');
  const [priceUsd, setPriceUsd] = useState('29.00');
  const [stockQty, setStockQty] = useState('10');
  const [productType, setProductType] = useState<'simple' | 'variable' | 'digital'>('simple');
  const [couponCode, setCouponCode] = useState('');
  const [couponAmount, setCouponAmount] = useState('10');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [p, c, o] = await Promise.all([
      apiRequest<{ items: ProductRow[] }>('/api/commerce/products'),
      apiRequest<{ items: CouponRow[] }>('/api/commerce/coupons'),
      apiRequest<{ items: OrderRow[] }>('/api/commerce/orders'),
    ]);
    setProducts(p.items);
    setCoupons(c.items);
    setOrders(o.items);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-normal">WooCommerce</h1>
        <div className="flex gap-1 rounded border border-[#c3c4c7] bg-white p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`inline-flex items-center gap-1 rounded px-3 py-1.5 font-medium ${
              tab === 'products' ? 'bg-[#2271b1] text-white' : 'text-slate-600'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Products ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('coupons')}
            className={`inline-flex items-center gap-1 rounded px-3 py-1.5 font-medium ${
              tab === 'coupons' ? 'bg-[#2271b1] text-white' : 'text-slate-600'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Coupons ({coupons.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`inline-flex items-center gap-1 rounded px-3 py-1.5 font-medium ${
              tab === 'orders' ? 'bg-[#2271b1] text-white' : 'text-slate-600'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Orders ({orders.length})
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      {tab === 'products' && (
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-4 shadow-xs">
            <h2 className="text-sm font-semibold">Add Product</h2>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Product Name"
              className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value as 'simple' | 'variable' | 'digital')}
              className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            >
              <option value="simple">Simple Product</option>
              <option value="variable">Variable Product</option>
              <option value="digital">Digital / Downloadable</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                value={priceUsd}
                onChange={(e) => setPriceUsd(e.target.value)}
                placeholder="Price ($)"
                className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder="Stock"
                className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!name.trim()) return;
                await apiRequest('/api/commerce/products', {
                  method: 'POST',
                  body: JSON.stringify({
                    name,
                    productType,
                    priceCents: Math.round(Number(priceUsd) * 100),
                    stockQty: Number(stockQty),
                  }),
                });
                setName('');
                setNotice('Product published to /shop!');
                void load();
              }}
              className="w-full rounded bg-[#2271b1] py-2 text-xs font-semibold text-white"
            >
              Publish Product
            </button>
          </div>

          <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#c3c4c7]">
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Price</th>
                  <th className="px-4 py-2.5">Stock</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold">
                      <a href={`/product/${p.slug}`} target="_blank" rel="noreferrer" className="text-[#2271b1] hover:underline">
                        {p.name}
                      </a>
                    </td>
                    <td className="px-4 py-3">{p.productType}</td>
                    <td className="px-4 py-3">${(p.priceCents / 100).toFixed(2)}</td>
                    <td className="px-4 py-3">{p.stockQty}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/commerce/products/${p.id}`, { method: 'DELETE' });
                          void load();
                        }}
                        className="text-[#d63638]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'coupons' && (
        <div className="space-y-4 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <div className="flex gap-2">
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="SAVE20"
              className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs uppercase"
            />
            <input
              type="number"
              value={couponAmount}
              onChange={(e) => setCouponAmount(e.target.value)}
              placeholder="% off"
              className="w-24 rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!couponCode.trim()) return;
                await apiRequest('/api/commerce/coupons', {
                  method: 'POST',
                  body: JSON.stringify({
                    code: couponCode,
                    discountType: 'percent',
                    amount: Number(couponAmount),
                  }),
                });
                setCouponCode('');
                void load();
              }}
              className="rounded bg-[#2271b1] px-4 py-1.5 text-xs font-semibold text-white"
            >
              Add Coupon
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {coupons.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded border border-slate-200 px-3 py-2">
                <span>
                  <strong>{c.code}</strong> — {c.amount}% ({c.discountType})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/commerce/coupons/${c.id}`, { method: 'DELETE' });
                    void load();
                  }}
                  className="text-[#d63638]"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#c3c4c7]">
                <th className="px-4 py-2.5">Order</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Total</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-semibold">{o.orderNumber}</td>
                  <td className="px-4 py-3">
                    {o.customerName} ({o.customerEmail})
                  </td>
                  <td className="px-4 py-3">${(o.totalCents / 100).toFixed(2)}</td>
                  <td className="px-4 py-3">
                    <select
                      value={o.status}
                      onChange={async (e) => {
                        await apiRequest(`/api/commerce/orders/${o.id}/status`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        void load();
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="pending">pending</option>
                      <option value="processing">processing</option>
                      <option value="completed">completed</option>
                      <option value="cancelled">cancelled</option>
                      <option value="refunded">refunded</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
