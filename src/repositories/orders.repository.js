const orders = new Map();

// Copies keep callers from mutating stored state without calling save().
const copy = (order) => structuredClone(order);

export function findAll() {
  return [...orders.values()].map(copy);
}

export function findById(id) {
  const order = orders.get(id);
  return order ? copy(order) : null;
}

export function save(order) {
  orders.set(order.id, copy(order));
  return copy(order);
}

export function reset() {
  orders.clear();
}
