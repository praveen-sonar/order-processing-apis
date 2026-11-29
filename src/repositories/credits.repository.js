// Store-credit ledger entries, keyed by customer ID.
const entriesByCustomer = new Map();

// Copies keep callers from mutating stored state without calling addEntry().
const copy = (value) => structuredClone(value);

export function findByCustomer(customerId) {
  return copy(entriesByCustomer.get(customerId) ?? []);
}

export function addEntry(entry) {
  const entries = entriesByCustomer.get(entry.customerId) ?? [];
  entries.push(copy(entry));
  entriesByCustomer.set(entry.customerId, entries);
  return copy(entry);
}

export function reset() {
  entriesByCustomer.clear();
}
