import { randomUUID } from 'node:crypto';
import * as repository from '../repositories/orders.repository.js';
import { AppError, conflict } from '../errors.js';
import { OrderStatus, getOrder } from './orders.service.js';

const REFUNDABLE_STATUSES = [OrderStatus.PAID, OrderStatus.PARTIALLY_REFUNDED];

/**
 * Status of an order after a refund of the given amount.
 * @param {number} orderTotal
 * @param {number} amount
 * @returns {string} REFUNDED or PARTIALLY_REFUNDED
 */
export function resolveRefundStatus(orderTotal, amount) {
  return amount === orderTotal ? OrderStatus.REFUNDED : OrderStatus.PARTIALLY_REFUNDED;
}

/**
 * Records a refund against a paid order.
 * @param {string} orderId
 * @param {{amount: number, reason: string}} input validated input
 * @returns {{refund: object, order: object}} the new refund and the updated order
 * @throws {AppError} 404 when missing, 409 when not refundable, 422 when the amount is too high
 */
export function processRefund(orderId, { amount, reason }) {
  const order = getOrder(orderId);

  if (!REFUNDABLE_STATUSES.includes(order.status)) {
    throw conflict('REFUND_NOT_ALLOWED', `Refunds require an order in ${REFUNDABLE_STATUSES.join(' or ')} status`);
  }
  if (amount > order.total) {
    throw new AppError(422, 'REFUND_EXCEEDS_ORDER_TOTAL', 'Refund amount exceeds the order total', {
      amount,
      orderTotal: order.total,
    });
  }

  const now = new Date().toISOString();
  const refund = { id: randomUUID(), amount, reason, createdAt: now };
  order.refunds.push(refund);
  order.status = resolveRefundStatus(order.total, amount);
  order.updatedAt = now;

  return { refund, order: repository.save(order) };
}

/**
 * @param {string} orderId
 * @returns {object[]} refunds of the order, oldest first
 * @throws {AppError} 404 when the order does not exist
 */
export function listRefunds(orderId) {
  return getOrder(orderId).refunds;
}
