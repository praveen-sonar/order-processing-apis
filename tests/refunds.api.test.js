import request from 'supertest';
import { createApp } from '../src/app.js';
import * as repository from '../src/repositories/orders.repository.js';
import * as creditsRepository from '../src/repositories/credits.repository.js';

// One server per file: supertest's per-request ephemeral servers are flaky under parallel workers.
let app;
beforeAll(() => {
  app = createApp().listen(0);
});
afterAll(() => new Promise((resolve) => app.close(resolve)));

const orderBody = {
  customerId: 'cust-42',
  items: [
    { sku: 'A-1', name: 'Widget', quantity: 2, unitPrice: 25 },
    { sku: 'B-2', name: 'Gadget', quantity: 1, unitPrice: 50 },
  ],
};

const createOrder = async () => (await request(app).post('/api/orders').send(orderBody)).body;

const createPaidOrder = async () => {
  const order = await createOrder();
  return (await request(app).put(`/api/orders/${order.id}`).send({ status: 'PAID' })).body;
};

const refund = (id, body) => request(app).post(`/api/orders/${id}/refunds`).send(body);

beforeEach(() => {
  repository.reset();
  creditsRepository.reset();
});

describe('POST /api/orders/:id/refunds', () => {
  test('processes a full refund', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 100, reason: 'Customer returned everything' });
    expect(res.status).toBe(201);
    expect(res.body.refund).toMatchObject({ amount: 100, reason: 'Customer returned everything' });
    expect(res.body.order.status).toBe('REFUNDED');
    expect(res.body.order.refunds).toHaveLength(1);
  });

  test('issues store credit when requested', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 30, reason: 'Credit please', method: 'STORE_CREDIT' });
    expect(res.status).toBe(201);
    expect(res.body.refund.method).toBe('STORE_CREDIT');
    expect(res.body.credit).toMatchObject({ customerId: 'cust-42', currency: 'USD', amount: 30, refundId: res.body.refund.id });
    const account = await request(app).get('/api/customers/cust-42/credits');
    expect(account.body.balances).toEqual({ USD: 30 });
  });

  test('defaults to refunding the original payment', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 30, reason: 'Money back' });
    expect(res.status).toBe(201);
    expect(res.body.refund.method).toBe('ORIGINAL_PAYMENT');
    expect(res.body.credit).toBeUndefined();
  });

  test('issues a refund of more than half of the total as store credit', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 75, reason: 'Money back please' });
    expect(res.status).toBe(201);
    expect(res.body.refund.method).toBe('STORE_CREDIT');
    expect(res.body.credit).toMatchObject({ customerId: 'cust-42', amount: 75 });
  });

  test('returns 400 for an unknown refund method', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 30, reason: 'x', method: 'CASH' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('method');
  });

  test('processes a partial refund', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 25.5, reason: 'Damaged widget' });
    expect(res.status).toBe(201);
    expect(res.body.order.status).toBe('PARTIALLY_REFUNDED');
  });

  test('returns 409 for an unpaid order', async () => {
    const order = await createOrder();
    const res = await refund(order.id, { amount: 10, reason: 'x' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REFUND_NOT_ALLOWED');
  });

  test('rejects a refund that would exceed the order total with 422', async () => {
    const order = await createPaidOrder();
    const res = await refund(order.id, { amount: 150, reason: 'Too much' });
    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: 'REFUND_EXCEEDS_ORDER_TOTAL',
      message: 'Refund amount exceeds the order total',
      details: { amount: 150, alreadyRefunded: 0, orderTotal: 100 },
    });
  });

  test.each([
    ['zero', { amount: 0, reason: 'x' }],
    ['negative', { amount: -10, reason: 'x' }],
    ['3 decimals', { amount: 10.123, reason: 'x' }],
    ['string', { amount: '10', reason: 'x' }],
    ['missing reason', { amount: 10 }],
  ])('returns 400 for an invalid amount or body (%s)', async (_name, body) => {
    const order = await createPaidOrder();
    const res = await refund(order.id, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('returns 404 for a non-existent order', async () => {
    const res = await refund('does-not-exist', { amount: 10, reason: 'x' });
    expect(res.status).toBe(404);
  });

  test('rejects a refund that would exceed the remaining refundable balance', async () => {
    const order = await createPaidOrder();
    expect((await refund(order.id, { amount: 60, reason: 'First refund' })).status).toBe(201);
    const res = await refund(order.id, { amount: 60, reason: 'Second refund' });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual({ amount: 60, alreadyRefunded: 60, orderTotal: 100 });
    const refunds = (await request(app).get(`/api/orders/${order.id}/refunds`)).body;
    expect(refunds.map((r) => r.amount)).toEqual([60]);
  });
});

describe('GET /api/orders/:id/refunds', () => {
  test('lists refunds for an order', async () => {
    const order = await createPaidOrder();
    await refund(order.id, { amount: 10, reason: 'First' });
    await refund(order.id, { amount: 20, reason: 'Second' });
    const res = await request(app).get(`/api/orders/${order.id}/refunds`);
    expect(res.status).toBe(200);
    expect(res.body.map((r) => [r.amount, r.reason])).toEqual([
      [10, 'First'],
      [20, 'Second'],
    ]);
  });

  test('returns an empty list for an order without refunds', async () => {
    const order = await createPaidOrder();
    expect((await request(app).get(`/api/orders/${order.id}/refunds`)).body).toEqual([]);
  });

  test('returns 404 for a non-existent order', async () => {
    expect((await request(app).get('/api/orders/nope/refunds')).status).toBe(404);
  });
});
