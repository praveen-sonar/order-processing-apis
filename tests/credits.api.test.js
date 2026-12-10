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
  customerId: 'cust-7',
  items: [{ sku: 'A-1', name: 'Widget', quantity: 4, unitPrice: 25 }],
};

const creditRefund = async (amount) => {
  const order = (await request(app).post('/api/orders').send(orderBody)).body;
  await request(app).put(`/api/orders/${order.id}`).send({ status: 'PAID' });
  return request(app).post(`/api/orders/${order.id}/refunds`).send({ amount, reason: 'Credit', method: 'STORE_CREDIT' });
};

beforeEach(() => {
  repository.reset();
  creditsRepository.reset();
});

describe('GET /api/customers/:customerId/credits', () => {
  test('returns the balance and entries of a customer', async () => {
    const { body: refund } = await creditRefund(15);
    await creditRefund(5.25);
    const res = await request(app).get('/api/customers/cust-7/credits');
    expect(res.status).toBe(200);
    expect(res.body.customerId).toBe('cust-7');
    expect(res.body.balances).toEqual({ USD: 20.25 });
    expect(res.body.entries).toHaveLength(2);
    expect(res.body.entries[0]).toEqual(refund.credit);
  });

  test('returns an empty account for a customer without credit', async () => {
    const res = await request(app).get('/api/customers/cust-none/credits');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ customerId: 'cust-none', balances: {}, entries: [] });
  });
});

describe('GET /api/customers/:customerId/credits/summary', () => {
  test('returns an HTML summary of the balances', async () => {
    await creditRefund(12.5);
    const res = await request(app).get('/api/customers/cust-7/credits/summary');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.text).toContain('<h2>Store credit for cust-7</h2>');
    expect(res.text).toContain('<li>12.50 USD</li>');
  });

  test('returns an empty list for a customer without credit', async () => {
    const res = await request(app).get('/api/customers/cust-none/credits/summary');
    expect(res.text).toContain('<ul></ul>');
  });

  test('escapes customer IDs and currencies before rendering the summary', async () => {
    const customerId = '<img src=x onerror=alert(1)>';
    const currency = '<svg onload=alert(1)>';
    creditsRepository.addEntry({ customerId, currency, amount: 12.5 });

    const res = await request(app).get(`/api/customers/${encodeURIComponent(customerId)}/credits/summary`);

    expect(res.status).toBe(200);
    expect(res.text).toContain('Store credit for &lt;img src=x onerror=alert(1)&gt;');
    expect(res.text).toContain('<li>12.50 &lt;svg onload=alert(1)&gt;</li>');
    expect(res.text).not.toContain('<img');
    expect(res.text).not.toContain('<svg');
  });
});

describe('POST /api/admin/reset', () => {
  test('clears store credit', async () => {
    await creditRefund(10);
    await request(app).post('/api/admin/reset');
    expect((await request(app).get('/api/customers/cust-7/credits')).body.entries).toEqual([]);
  });
});
