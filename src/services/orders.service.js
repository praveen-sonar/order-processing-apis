import { randomUUID } from 'node:crypto';
import * as repository from '../repositories/orders.repository.js';
import { conflict, notFound } from '../errors.js';

export const OrderStatus = Object.freeze({
  CREATED: 'CREATED',
  PAID: 'PAID',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
  REFUNDED: 'REFUNDED',
  CANCELLED: 'CANCELLED',
});

const TRANSITIONS = {
  [OrderStatus.CREATED]: [OrderStatus.PAID, OrderStatus.CANCELLED],
};

/**
 * Rounds a monetary value to 2 decimals.
 * @param {number} value
 * @returns {number}
 */
export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes the order total as the sum of quantity * unitPrice.
 * @param {{quantity: number, unitPrice: number}[]} items
 * @returns {number} total rounded to 2 decimals
 */
export function calculateTotal(items) {
  return roundMoney(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
}

/**
 * Whether an order may move from one status to another through an update.
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Creates an order in CREATED status.
 * @param {{customerId: string, currency?: string, items: object[]}} input validated input
 * @returns {object} the stored order
 */
export function createOrder({ customerId, currency = 'USD', items }) {
  const now = new Date().toISOString();
  return repository.save({
    id: randomUUID(),
    customerId,
    currency,
    items,
    total: calculateTotal(items),
    status: OrderStatus.CREATED,
    refunds: [],
    createdAt: now,
    updatedAt: now,
  });
}

/** @returns {object[]} all orders, oldest first */
export function listOrders() {
  return repository.findAll();
}

/**
 * @param {string} id
 * @returns {object} the order
 * @throws {AppError} 404 when the order does not exist
 */
export function getOrder(id) {
  const order = repository.findById(id);
  if (!order) {
    throw notFound('Order not found');
  }
  return order;
}

/**
 * Updates customer, items and/or status. Customer and items can only change while the
 * order is CREATED; status follows the allowed transitions.
 * @param {string} id
 * @param {{customerId?: string, items?: object[], status?: string}} changes validated changes
 * @returns {object} the updated order
 * @throws {AppError} 404 when missing, 409 for a locked order or an invalid transition
 */
export function updateOrder(id, changes) {
  const order = getOrder(id);
  const { status, customerId, items } = changes;

  if (customerId !== undefined || items !== undefined) {
    if (order.status !== OrderStatus.CREATED) {
      throw conflict('ORDER_NOT_MODIFIABLE', `Order can only be modified while in ${OrderStatus.CREATED} status`);
    }
    order.customerId = customerId ?? order.customerId;
    order.items = items ?? order.items;
  }

  if (status !== undefined && status !== order.status) {
    if (!canTransition(order.status, status)) {
      throw conflict('INVALID_STATUS_TRANSITION', `Cannot change status from ${order.status} to ${status}`);
    }
    order.status = status;
  }

  order.total = calculateTotal(order.items);
  order.updatedAt = new Date().toISOString();
  return repository.save(order);
}
