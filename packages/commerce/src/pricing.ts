export interface CartLineItem {
  productId: string;
  variantId?: string | null;
  name: string;
  sku: string;
  quantity: number;
  unitPriceCents: number;
}

export interface CouponSpec {
  code: string;
  discountType: 'percent' | 'fixed';
  amount: number;
  minOrderCents: number;
}

export interface CartTotals {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  shippingCents: number;
  totalCents: number;
}

/**
 * Pure integer-cent cart & checkout calculation (subtotal, coupon, shipping, tax).
 */
export function calculateCartTotals(
  items: CartLineItem[],
  coupon?: CouponSpec | null,
  taxRatePercent = 0,
  shippingCents = 0,
): CartTotals {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.max(0, item.unitPriceCents) * Math.max(1, item.quantity),
    0,
  );

  let discountCents = 0;
  if (coupon && subtotalCents >= coupon.minOrderCents) {
    if (coupon.discountType === 'percent') {
      discountCents = Math.round((subtotalCents * Math.min(100, Math.max(0, coupon.amount))) / 100);
    } else {
      discountCents = Math.min(subtotalCents, Math.max(0, coupon.amount));
    }
  }

  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round((taxableCents * Math.max(0, taxRatePercent)) / 100);
  const effectiveShipping = items.length > 0 ? Math.max(0, shippingCents) : 0;
  const totalCents = taxableCents + taxCents + effectiveShipping;

  return {
    subtotalCents,
    discountCents,
    taxCents,
    shippingCents: effectiveShipping,
    totalCents,
  };
}

export function formatCents(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(cents / 100);
}
