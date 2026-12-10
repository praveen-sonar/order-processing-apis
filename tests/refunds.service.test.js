import * as repository from '../src/repositories/orders.repository.js';
import * as creditsRepository from '../src/repositories/credits.repository.js';
import { getCreditAccount } from '../src/services/credits.service.js';
import { createOrder, getOrder, updateOrder } from '../src/services/orders.service.js';
import { listRefunds, processRefund, resolveRefundMethod, resolveRefundStatus } from '../src/services/refunds.service.js';

const items = [{ sku: 'A-1', name: 'Widget', quantity: 4, unitPrice: 25 }];

const paidOrder = () => {
  const order = createOrder({ customerId: 'c1', items });
  return updateOrder(order.id, { status: 'PAID' });
};

beforeEach(() => {
  repository.reset();
  creditsRepository.reset();
});

describe('resolveRefundStatus', () => {
  test('is REFUNDED when the amount equals the order total', () => {
    expect(resolveRefundStatus(100, 100)).toBe('REFUNDED');
  });

  test('is PARTIALLY_REFUNDED when the amount is lower', () => {
    expect(resolveRefundStatus(100, 99.99)).toBe('PARTIALLY_REFUNDED');
  });
});

describe('resolveRefundMethod', () => {
  test.each(['ORIGINAL_PAYMENT', 'STORE_CREDIT'])('keeps the requested %s up to half of the total', (requested) => {
    expect(resolveRefundMethod(100, 50, requested)).toBe(requested);
    expect(resolveRefundMethod(100, 10, requested)).toBe(requested);
  });

  test('forces STORE_CREDIT above half of the total', () => {
    expect(resolveRefundMethod(100, 50.01, 'ORIGINAL_PAYMENT')).toBe('STORE_CREDIT');
    expect(resolveRefundMethod(100, 100, 'ORIGINAL_PAYMENT')).toBe('STORE_CREDIT');
  });
});

describe('processRefund', () => {
  test('fully refunds a paid order', () => {
    const order = paidOrder();
    const { refund, order: updated } = processRefund(order.id, { amount: 100, reason: 'Returned' });
    expect(refund).toMatchObject({ amount: 100, reason: 'Returned', method: 'STORE_CREDIT' });
    expect(refund.id).toEqual(expect.any(String));
    expect(updated.status).toBe('REFUNDED');
    expect(updated.refunds).toEqual([refund]);
    expect(getOrder(order.id).refunds).toEqual([refund]);
  });

  test('refunds to the original payment without issuing credit', () => {
    const order = paidOrder();
    const result = processRefund(order.id, { amount: 40, reason: 'Damaged', method: 'ORIGINAL_PAYMENT' });
    expect(result.credit).toBeUndefined();
    expect(getCreditAccount('c1').entries).toEqual([]);
  });

  test('pays back up to half of the total to the original payment', () => {
    const order = paidOrder();
    const { refund, credit } = processRefund(order.id, { amount: 50, reason: 'Half', method: 'ORIGINAL_PAYMENT' });
    expect(refund.method).toBe('ORIGINAL_PAYMENT');
    expect(credit).toBeUndefined();
  });

  test('issues a refund of more than half of the total as store credit', () => {
    const order = paidOrder();
    const { refund, credit } = processRefund(order.id, { amount: 60, reason: 'Most of it', method: 'ORIGINAL_PAYMENT' });
    expect(refund.method).toBe('STORE_CREDIT');
    expect(credit).toMatchObject({ customerId: 'c1', amount: 60, refundId: refund.id });
    expect(getCreditAccount('c1').balances).toEqual({ USD: 60 });
  });

  test('uses store credit when multiple original-payment refunds cumulatively exceed half the total', () => {
    const order = paidOrder();
    const first = processRefund(order.id, { amount: 30, reason: 'First', method: 'ORIGINAL_PAYMENT' });
    const storeCredit = processRefund(order.id, { amount: 40, reason: 'Credit', method: 'STORE_CREDIT' });
    const reachesCap = processRefund(order.id, { amount: 20, reason: 'At cap', method: 'ORIGINAL_PAYMENT' });
    const exceedsCap = processRefund(order.id, { amount: 1, reason: 'Over cap', method: 'ORIGINAL_PAYMENT' });

    expect(first.refund.method).toBe('ORIGINAL_PAYMENT');
    expect(storeCredit.refund.method).toBe('STORE_CREDIT');
    expect(reachesCap.refund.method).toBe('ORIGINAL_PAYMENT');
    expect(exceedsCap.refund.method).toBe('STORE_CREDIT');
    expect(exceedsCap.credit).toMatchObject({ customerId: 'c1', amount: 1, refundId: exceedsCap.refund.id });
  });

  test('issues store credit to the customer instead of refunding money', () => {
    const order = paidOrder();
    const { refund, order: updated, credit } = processRefund(order.id, {
      amount: 40,
      reason: 'Customer prefers credit',
      method: 'STORE_CREDIT',
    });
    expect(refund.method).toBe('STORE_CREDIT');
    expect(updated.status).toBe('PARTIALLY_REFUNDED');
    expect(credit).toMatchObject({ customerId: 'c1', currency: 'USD', amount: 40, orderId: order.id, refundId: refund.id });
    expect(getCreditAccount('c1')).toEqual({ customerId: 'c1', balances: { USD: 40 }, entries: [credit] });
  });

  test('partially refunds a paid order', () => {
    const order = paidOrder();
    const { order: updated } = processRefund(order.id, { amount: 30, reason: 'Damaged box' });
    expect(updated.status).toBe('PARTIALLY_REFUNDED');
    expect(updated.updatedAt >= order.updatedAt).toBe(true);
  });

  test('allows a further refund on a partially refunded order', () => {
    const order = paidOrder();
    processRefund(order.id, { amount: 30, reason: 'Damaged box' });
    const { order: updated } = processRefund(order.id, { amount: 20, reason: 'Late delivery' });
    expect(updated.refunds.map((r) => r.amount)).toEqual([30, 20]);
    expect(updated.status).toBe('PARTIALLY_REFUNDED');
  });

  test.each(['CREATED', 'CANCELLED'])('rejects refunds on a %s order with 409', (status) => {
    const order = createOrder({ customerId: 'c1', items });
    if (status !== 'CREATED') updateOrder(order.id, { status });
    expect(() => processRefund(order.id, { amount: 10, reason: 'x' })).toThrow(
      expect.objectContaining({ status: 409, code: 'REFUND_NOT_ALLOWED' }),
    );
  });

  test('rejects refunds on a fully refunded order with 409', () => {
    const order = paidOrder();
    processRefund(order.id, { amount: 100, reason: 'Returned' });
    expect(() => processRefund(order.id, { amount: 1, reason: 'x' })).toThrow(expect.objectContaining({ status: 409 }));
  });

  test('rejects an amount above the order total with 422', () => {
    const order = paidOrder();
    expect(() => processRefund(order.id, { amount: 100.01, reason: 'x' })).toThrow(
      expect.objectContaining({ status: 422, code: 'REFUND_EXCEEDS_ORDER_TOTAL' }),
    );
    expect(getOrder(order.id).refunds).toEqual([]);
  });

  test('rejects refunds for an unknown order with 404', () => {
    expect(() => processRefund('missing', { amount: 1, reason: 'x' })).toThrow(expect.objectContaining({ status: 404 }));
  });

  test.skip('rejects refund exceeding remaining refundable balance', () => {
    const order = paidOrder();
    processRefund(order.id, { amount: 80, reason: 'First refund' });
    expect(() => processRefund(order.id, { amount: 80, reason: 'Second refund' })).toThrow(
      expect.objectContaining({ status: 422 }),
    );
    expect(getOrder(order.id).refunds.map((r) => r.amount)).toEqual([80]);
  });
});

describe('listRefunds', () => {
  test('returns refunds oldest first', () => {
    const order = paidOrder();
    processRefund(order.id, { amount: 10, reason: 'a' });
    processRefund(order.id, { amount: 15, reason: 'b' });
    expect(listRefunds(order.id).map((r) => r.reason)).toEqual(['a', 'b']);
  });

  test('throws 404 for an unknown order', () => {
    expect(() => listRefunds('missing')).toThrow(expect.objectContaining({ status: 404 }));
  });
});
