function computeSubtotal(items) {
  return items.reduce(
    (subtotal, item) => subtotal + item.qty * item.unit_price_cents,
    0,
  );
}

module.exports = { computeSubtotal };
