import { jest } from '@jest/globals';
import * as repository from '../src/repositories/orders.repository.js';
import {
  OrderStatus,
  calculateTotal,
  canTransition,
  createOrder,
  getOrder,
  listOrders,
  roundMoney,
  updateOrder,
} from '../src/services/orders.service.js';
import { createOrderSchema, refundSchema, updateOrderSchema, validate } from '../src/validation/schemas.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { seed } from '../src/seed.js';

const items = [
  { sku: 'A-1', name: 'Widget', quantity: 2, unitPrice: 25 },
  { sku: 'B-2', name: 'Gadget', quantity: 1, unitPrice: 50 },
];

beforeEach(() => {
  repository.reset();
});

describe('calculateTotal', () => {
  test('sums quantity * unitPrice', () => {
    expect(calculateTotal(items)).toBe(100);
  });

  test('rounds to 2 decimals', () => {
    expect(calculateTotal([{ quantity: 3, unitPrice: 0.1 }])).toBe(0.3);
    expect(calculateTotal([{ quantity: 1, unitPrice: 1.005 }])).toBe(1.01);
    expect(roundMoney(10.456)).toBe(10.46);
  });

  test('is 0 for free items', () => {
    expect(calculateTotal([{ quantity: 5, unitPrice: 0 }])).toBe(0);
  });
});

describe('canTransition', () => {
  test.each([
    ['CREATED', 'PAID', true],
    ['CREATED', 'CANCELLED', true],
    ['CREATED', 'REFUNDED', false],
    ['PAID', 'CANCELLED', false],
    ['PAID', 'CREATED', false],
    ['CANCELLED', 'PAID', false],
    ['REFUNDED', 'PAID', false],
  ])('%s -> %s is %s', (from, to, allowed) => {
    expect(canTransition(from, to)).toBe(allowed);
  });
});

describe('createOrder / getOrder / listOrders', () => {
  test('creates an order in CREATED status with a computed total', () => {
    const order = createOrder({ customerId: 'c1', items });
    expect(order).toMatchObject({ customerId: 'c1', currency: 'USD', total: 100, status: 'CREATED', refunds: [] });
    expect(order.id).toEqual(expect.any(String));
    expect(order.createdAt).toBe(order.updatedAt);
    expect(getOrder(order.id)).toEqual(order);
    expect(listOrders()).toEqual([order]);
  });

  test('getOrder throws 404 for an unknown id', () => {
    expect(() => getOrder('missing')).toThrow(expect.objectContaining({ status: 404, code: 'NOT_FOUND' }));
  });

  test('returned orders are copies of the stored state', () => {
    const order = createOrder({ customerId: 'c1', items });
    order.items.push({ sku: 'X', name: 'X', quantity: 1, unitPrice: 1 });
    expect(getOrder(order.id).items).toHaveLength(2);
  });
});

describe('updateOrder', () => {
  test('changes items and recomputes the total while CREATED', () => {
    const order = createOrder({ customerId: 'c1', items });
    const updated = updateOrder(order.id, {
      customerId: 'c2',
      items: [{ sku: 'A-1', name: 'Widget', quantity: 4, unitPrice: 12.5 }],
    });
    expect(updated).toMatchObject({ customerId: 'c2', total: 50, status: 'CREATED' });
  });

  test('moves CREATED to PAID and CANCELLED', () => {
    const a = createOrder({ customerId: 'c1', items });
    const b = createOrder({ customerId: 'c1', items });
    expect(updateOrder(a.id, { status: OrderStatus.PAID }).status).toBe('PAID');
    expect(updateOrder(b.id, { status: OrderStatus.CANCELLED }).status).toBe('CANCELLED');
  });

  test('accepts the current status as a no-op', () => {
    const order = createOrder({ customerId: 'c1', items });
    expect(updateOrder(order.id, { status: 'CREATED' }).status).toBe('CREATED');
  });

  test('rejects item changes once the order is no longer CREATED', () => {
    const order = createOrder({ customerId: 'c1', items });
    updateOrder(order.id, { status: 'PAID' });
    expect(() => updateOrder(order.id, { items })).toThrow(
      expect.objectContaining({ status: 409, code: 'ORDER_NOT_MODIFIABLE' }),
    );
    expect(() => updateOrder(order.id, { customerId: 'c9' })).toThrow(expect.objectContaining({ status: 409 }));
  });

  test('rejects invalid status transitions', () => {
    const order = createOrder({ customerId: 'c1', items });
    expect(() => updateOrder(order.id, { status: 'REFUNDED' })).toThrow(
      expect.objectContaining({ status: 409, code: 'INVALID_STATUS_TRANSITION' }),
    );
    updateOrder(order.id, { status: 'CANCELLED' });
    expect(() => updateOrder(order.id, { status: 'PAID' })).toThrow(expect.objectContaining({ status: 409 }));
  });
});

describe('validation schemas', () => {
  const issuesOf = (schema, data) => {
    try {
      validate(schema, data);
    } catch (err) {
      return err;
    }
    throw new Error('expected validation to fail');
  };

  test('applies the USD default currency', () => {
    expect(validate(createOrderSchema, { customerId: 'c1', items }).currency).toBe('USD');
  });

  test.each([
    ['no items', { customerId: 'c1', items: [] }],
    ['zero quantity', { customerId: 'c1', items: [{ ...items[0], quantity: 0 }] }],
    ['fractional quantity', { customerId: 'c1', items: [{ ...items[0], quantity: 1.5 }] }],
    ['negative price', { customerId: 'c1', items: [{ ...items[0], unitPrice: -1 }] }],
    ['3-decimal price', { customerId: 'c1', items: [{ ...items[0], unitPrice: 1.234 }] }],
    ['missing customer', { items }],
    ['bad currency', { customerId: 'c1', currency: 'usd', items }],
    ['unknown field', { customerId: 'c1', items, total: 1 }],
  ])('createOrderSchema rejects %s', (_name, body) => {
    const err = issuesOf(createOrderSchema, body);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(err.details.length).toBeGreaterThan(0);
  });

  test('updateOrderSchema requires at least one known field', () => {
    expect(issuesOf(updateOrderSchema, {}).status).toBe(400);
    expect(issuesOf(updateOrderSchema, { status: 'SHIPPED' }).status).toBe(400);
    expect(issuesOf(updateOrderSchema, { refunds: [] }).status).toBe(400);
  });

  test.each([0, -5, 10.001, '10'])('refundSchema rejects amount %p', (amount) => {
    expect(issuesOf(refundSchema, { amount, reason: 'x' }).details[0].path).toBe('amount');
  });

  test('refundSchema accepts STORE_CREDIT and rejects unknown methods', () => {
    expect(validate(refundSchema, { amount: 5, reason: 'x', method: 'STORE_CREDIT' }).method).toBe('STORE_CREDIT');
    expect(issuesOf(refundSchema, { amount: 5, reason: 'x', method: 'CASH' }).details[0].path).toBe('method');
  });

  test('refundSchema accepts 2-decimal amounts', () => {
    expect(validate(refundSchema, { amount: 0.29, reason: ' late ' })).toEqual({
      amount: 0.29,
      reason: 'late',
      method: 'ORIGINAL_PAYMENT',
    });
  });
});

describe('errorHandler', () => {
  const res = () => {
    const r = {};
    r.status = jest.fn(() => r);
    r.json = jest.fn(() => r);
    return r;
  };

  test('maps oversized bodies to 413', () => {
    const r = res();
    errorHandler({ type: 'entity.too.large' }, {}, r, () => {});
    expect(r.status).toHaveBeenCalledWith(413);
  });

  test('hides unexpected errors behind a generic 500', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = res();
    errorHandler(new Error('db password is hunter2'), {}, r, () => {});
    expect(r.status).toHaveBeenCalledWith(500);
    expect(r.json).toHaveBeenCalledWith({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    spy.mockRestore();
  });
});

describe('seed', () => {
  test('loads one CREATED and one PAID order', () => {
    seed();
    expect(listOrders().map((o) => o.status)).toEqual(['CREATED', 'PAID']);
  });
});
