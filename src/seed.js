import { createOrder, updateOrder, OrderStatus } from './services/orders.service.js';

/** Loads a couple of demo orders: one CREATED and one PAID. */
export function seed() {
  createOrder({
    customerId: 'cust-1001',
    items: [
      { sku: 'KB-001', name: 'Mechanical Keyboard', quantity: 1, unitPrice: 89.99 },
      { sku: 'MS-002', name: 'Wireless Mouse', quantity: 2, unitPrice: 24.5 },
    ],
  });
  const paid = createOrder({
    customerId: 'cust-1002',
    currency: 'EUR',
    items: [{ sku: 'HD-010', name: 'Noise Cancelling Headphones', quantity: 1, unitPrice: 199 }],
  });
  updateOrder(paid.id, { status: OrderStatus.PAID });
}
