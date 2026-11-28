import request from 'supertest';
import { createApp } from '../src/app.js';
import * as repository from '../src/repositories/orders.repository.js';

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

const createOrder = async (body = orderBody) => (await request(app).post('/api/orders').send(body)).body;

beforeEach(() => {
  repository.reset();
});

describe('GET /api/health', () => {
  test('reports ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'order-processing-apis' });
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('GET /', () => {
  test('serves the demo UI', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<title>Order Processing APIs</title>');
  });
});

describe('POST /api/orders', () => {
  test('creates an order with a server-side total', async () => {
    const res = await request(app).post('/api/orders').send({ ...orderBody, currency: 'EUR' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ customerId: 'cust-42', currency: 'EUR', total: 100, status: 'CREATED', refunds: [] });
  });

  test('rejects a client-supplied total', async () => {
    const res = await request(app).post('/api/orders').send({ ...orderBody, total: 1 });
    expect(res.status).toBe(400);
  });

  test('returns 400 with details for invalid items', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({ customerId: 'c', items: [{ sku: 'A', name: 'A', quantity: 0, unitPrice: -1 }] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.path)).toEqual(['items.0.quantity', 'items.0.unitPrice']);
  });

  test('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/orders').set('Content-Type', 'application/json').send('{"customerId":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
  });
});

describe('GET /api/orders', () => {
  test('lists orders oldest first', async () => {
    const a = await createOrder();
    const b = await createOrder({ ...orderBody, customerId: 'cust-43' });
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(200);
    expect(res.body.map((o) => o.id)).toEqual([a.id, b.id]);
  });

  test('returns an empty list when there are no orders', async () => {
    expect((await request(app).get('/api/orders')).body).toEqual([]);
  });
});

describe('GET /api/orders/export', () => {
  test('downloads all orders as CSV', async () => {
    const a = await createOrder();
    const b = await createOrder({ ...orderBody, customerId: 'cust-43' });
    const res = await request(app).get('/api/orders/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="orders.csv"');
    const lines = res.text.trimEnd().split('\r\n');
    expect(lines[0]).toBe('id,customerId,currency,status,itemCount,total,refundedTotal,createdAt,updatedAt');
    expect(lines.slice(1).map((line) => line.split(',')[0])).toEqual([a.id, b.id]);
  });

  test('returns only the header when there are no orders', async () => {
    const res = await request(app).get('/api/orders/export');
    expect(res.status).toBe(200);
    expect(res.text).toBe('id,customerId,currency,status,itemCount,total,refundedTotal,createdAt,updatedAt\r\n');
  });
});

describe('GET /api/orders/:id', () => {
  test('returns the order', async () => {
    const order = await createOrder();
    const res = await request(app).get(`/api/orders/${order.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(order);
  });

  test('returns 404 for an unknown order', async () => {
    const res = await request(app).get('/api/orders/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
  });
});

describe('PUT /api/orders/:id', () => {
  test('updates items and recomputes the total', async () => {
    const order = await createOrder();
    const res = await request(app)
      .put(`/api/orders/${order.id}`)
      .send({ items: [{ sku: 'C-3', name: 'Cable', quantity: 3, unitPrice: 9.99 }] });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(29.97);
    expect(res.body.updatedAt >= order.updatedAt).toBe(true);
  });

  test('pays an order', async () => {
    const order = await createOrder();
    const res = await request(app).put(`/api/orders/${order.id}`).send({ status: 'PAID' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('PAID');
  });

  test('returns 409 when changing items of a paid order', async () => {
    const order = await createOrder();
    await request(app).put(`/api/orders/${order.id}`).send({ status: 'PAID' });
    const res = await request(app).put(`/api/orders/${order.id}`).send({ items: orderBody.items });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_NOT_MODIFIABLE');
  });

  test('returns 409 for an invalid status transition', async () => {
    const order = await createOrder();
    await request(app).put(`/api/orders/${order.id}`).send({ status: 'CANCELLED' });
    const res = await request(app).put(`/api/orders/${order.id}`).send({ status: 'PAID' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  test('returns 400 for an empty or unknown update', async () => {
    const order = await createOrder();
    expect((await request(app).put(`/api/orders/${order.id}`).send({})).status).toBe(400);
    expect((await request(app).put(`/api/orders/${order.id}`).send({ status: 'SHIPPED' })).status).toBe(400);
  });

  test('returns 404 for an unknown order', async () => {
    expect((await request(app).put('/api/orders/nope').send({ status: 'PAID' })).status).toBe(404);
  });
});

describe('POST /api/admin/reset', () => {
  test('clears the store and reloads the seed data', async () => {
    await createOrder();
    await createOrder();
    await createOrder();
    const res = await request(app).post('/api/admin/reset');
    expect(res.status).toBe(200);
    const orders = (await request(app).get('/api/orders')).body;
    expect(orders.map((o) => o.status)).toEqual(['CREATED', 'PAID']);
  });
});

describe('unknown API routes', () => {
  test('return 404 in the standard error shape', async () => {
    const res = await request(app).get('/api/unknown');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
});
