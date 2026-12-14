document.addEventListener('alpine:init', () => {
  const Alpine = window.Alpine;
  if (!Alpine) return;

  function getCartId(createIfMissing) {
    const match = document.cookie
      .split('; ')
      .find((row) => row.startsWith('wpc_cart_id='));
    let cartId = match ? match.split('=')[1] : '';
    if (!cartId && createIfMissing) {
      cartId = crypto.randomUUID();
      document.cookie = `wpc_cart_id=${cartId}; path=/; max-age=${60 * 60 * 24 * 7}`;
    }
    return cartId;
  }

  // Global Cart Store shared across Header Badge & Product Pages
  Alpine.store('cart', {
    count: 0,
    async init() {
      const cartId = getCartId(false);
      if (!cartId) return;
      try {
        const res = await fetch(`/api/commerce/cart?cartId=${encodeURIComponent(cartId)}`);
        if (!res.ok) return;
        const data = await res.json();
        this.count = (data.items || []).reduce((sum, i) => sum + (i.quantity || 1), 0);
      } catch {
        // ignore
      }
    },
    async add(productId, variantId, quantity) {
      const cartId = getCartId(true);
      const res = await fetch('/api/commerce/cart/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          cartId,
          productId,
          variantId: variantId || null,
          quantity: Number(quantity) || 1,
        }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      this.count = (data.items || []).reduce((sum, i) => sum + (i.quantity || 1), 0);
      return true;
    },
  });

  // Live FTS5 Search Dropdown Component
  Alpine.data('wpcSearch', () => ({
    query: '',
    results: [],
    open: false,
    _timer: null,
    onInput() {
      clearTimeout(this._timer);
      const q = this.query.trim();
      if (q.length < 2) {
        this.results = [];
        this.open = false;
        return;
      }
      this._timer = setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/contents?status=published&limit=5&q=${encodeURIComponent(q)}`,
          );
          if (!res.ok) return;
          const data = await res.json();
          this.results = data.items || [];
          this.open = this.results.length > 0;
        } catch {
          // ignore
        }
      }, 200);
    },
  }));

  // Interactive Product Variant Selector + Add to Cart
  Alpine.data('wpcProductBuy', (cfg) => ({
    productId: cfg.productId,
    basePriceCents: cfg.basePriceCents,
    variants: cfg.variants || [],
    variantId: cfg.variants?.[0]?.id || '',
    quantity: 1,
    adding: false,
    added: false,
    get priceLabel() {
      const v = this.variants.find((item) => item.id === this.variantId);
      const cents = v ? v.priceCents : this.basePriceCents;
      return `$${(Number(cents || 0) / 100).toFixed(2)}`;
    },
    async submit(e) {
      if (e && e.preventDefault) e.preventDefault();
      this.adding = true;
      this.added = false;
      try {
        this.added = await Alpine.store('cart').add(
          this.productId,
          this.variantId,
          this.quantity,
        );
      } finally {
        this.adding = false;
      }
    },
  }));
});
