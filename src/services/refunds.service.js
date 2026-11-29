import { randomUUID } from 'node:crypto';
import * as repository from '../repositories/orders.repository.js';
import { AppError, conflict } from '../errors.js';
import { OrderStatus, getOrder, roundMoney } from './orders.service.js';
import { issueCredit } from './credits.service.js';

export const RefundMethod = Object.freeze({
  ORIGINAL_PAYMENT: 'ORIGINAL_PAYMENT',
  STORE_CREDIT: 'STORE_CREDIT',
});

const REFUNDABLE_STATUSES = [OrderStatus.PAID, OrderStatus.PARTIALLY_REFUNDED];

// Refunds above this share of the order total are always issued as store credit.
const MAX_PAYMENT_REFUND_SHARE = 0.5;

/**
 * Method a refund is paid with: store credit when the amount is more than half of the order
 * total, including refunds already paid back to the original payment, otherwise the
 * requested method.
 * @param {number} orderTotal
 * @param {number} amount
 * @param {string} requested
 * @param {number} [alreadyPaidBack] sum of earlier refunds paid to the original payment
 * @returns {string} ORIGINAL_PAYMENT or STORE_CREDIT
 */
export function resolveRefundMethod(orderTotal, amount, requested, alreadyPaidBack = 0) {
  return alreadyPaidBack + amount > orderTotal * MAX_PAYMENT_REFUND_SHARE ? RefundMethod.STORE_CREDIT : requested;
}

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
 * Records a refund against a paid order, paid back to the original payment or issued as
 * store credit on the customer's account. Refunds of more than half the order total are
 * always issued as store credit, whatever method was requested.
 * @param {string} orderId
 * @param {{amount: number, reason: string, method?: string}} input validated input
 * @returns {{refund: object, order: object, credit?: object}} the new refund, the updated order
 *   and, for store-credit refunds, the credit entry
 * @throws {AppError} 404 when missing, 409 when not refundable, 422 when cumulative refunds exceed the order total
 */
export function processRefund(orderId, { amount, reason, method = RefundMethod.ORIGINAL_PAYMENT }) {
  const order = getOrder(orderId);

  if (!REFUNDABLE_STATUSES.includes(order.status)) {
    throw conflict('REFUND_NOT_ALLOWED', `Refunds require an order in ${REFUNDABLE_STATUSES.join(' or ')} status`);
  }
  const alreadyRefunded = roundMoney(order.refunds.reduce((sum, refund) => sum + refund.amount, 0));
  const cumulativeRefund = roundMoney(alreadyRefunded + amount);
  if (cumulativeRefund > order.total) {
    throw new AppError(422, 'REFUND_EXCEEDS_ORDER_TOTAL', 'Refund amount exceeds the order total', {
      amount,
      alreadyRefunded,
      orderTotal: order.total,
    });
  }

  const paidBack = order.refunds
    .filter((r) => (r.method ?? RefundMethod.ORIGINAL_PAYMENT) === RefundMethod.ORIGINAL_PAYMENT)
    .reduce((sum, r) => sum + r.amount, 0);
  const refundMethod = resolveRefundMethod(order.total, amount, method, paidBack);
  const now = new Date().toISOString();
  const refund = { id: randomUUID(), amount, reason, method: refundMethod, createdAt: now };
  order.refunds.push(refund);
  order.status = resolveRefundStatus(order.total, cumulativeRefund);
  order.updatedAt = now;

  const saved = repository.save(order);

  if (refundMethod === RefundMethod.STORE_CREDIT) {
    const credit = issueCredit({
      customerId: order.customerId,
      currency: order.currency,
      amount,
      orderId: order.id,
      refundId: refund.id,
    });
    return { refund, order: saved, credit };
  }
  return { refund, order: saved };
}

/**
 * @param {string} orderId
 * @returns {object[]} refunds of the order, oldest first
 * @throws {AppError} 404 when the order does not exist
 */
export function listRefunds(orderId) {
  return getOrder(orderId).refunds;
}
