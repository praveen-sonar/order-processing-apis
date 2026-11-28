import * as repository from '../src/repositories/orders.repository.js';
import { OrderStatus, createOrder, updateOrder } from '../src/services/orders.service.js';
import { processRefund } from '../src/services/refunds.service.js';
import { CSV_COLUMNS, exportOrdersCsv, toCsvField } from '../src/services/export.service.js';

const items = [
  { sku: 'A-1', name: 'Widget', quantity: 2, unitPrice: 25 },
  { sku: 'B-2', name: 'Gadget', quantity: 1, unitPrice: 50 },
];

const parseLines = (csv) => csv.split('\r\n').slice(0, -1);

beforeEach(() => {
  repository.reset();
});

describe('toCsvField', () => {
  test('writes numbers and plain strings as is', () => {
    expect(toCsvField(12.5)).toBe('12.5');
    expect(toCsvField('cust-1')).toBe('cust-1');
  });

  test('quotes fields containing commas, quotes or line breaks', () => {
    expect(toCsvField('a,b')).toBe('"a,b"');
    expect(toCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(toCsvField('line1\nline2')).toBe('"line1\nline2"');
  });

  test.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx'])('neutralises formula-like string %j', (value) => {
    expect(toCsvField(value).replace(/^"/, '')).toMatch(/^'/);
  });

  test('quotes a neutralised formula that also needs quoting', () => {
    expect(toCsvField('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
  });
});

describe('exportOrdersCsv', () => {
  test('returns only the header row when there are no orders', () => {
    expect(exportOrdersCsv()).toBe(`${CSV_COLUMNS.join(',')}\r\n`);
  });

  test('writes one row per order, oldest first', () => {
    const first = createOrder({ customerId: 'cust-1', items });
    const second = createOrder({ customerId: 'cust-2', currency: 'EUR', items: [items[0]] });

    const [header, ...rows] = parseLines(exportOrdersCsv());

    expect(header).toBe('id,customerId,currency,status,itemCount,total,refundedTotal,createdAt,updatedAt');
    expect(rows).toEqual([
      `${first.id},cust-1,USD,CREATED,3,100,0,${first.createdAt},${first.updatedAt}`,
      `${second.id},cust-2,EUR,CREATED,2,50,0,${second.createdAt},${second.updatedAt}`,
    ]);
  });

  test('reports the refunded total and current status', () => {
    const order = createOrder({ customerId: 'cust-1', items });
    updateOrder(order.id, { status: OrderStatus.PAID });
    processRefund(order.id, { amount: 10.1, reason: 'Damaged' });
    processRefund(order.id, { amount: 20.2, reason: 'Late' });

    const [, row] = parseLines(exportOrdersCsv());

    expect(row.split(',').slice(3, 7)).toEqual(['PARTIALLY_REFUNDED', '3', '100', '30.3']);
  });

  test('escapes a formula-like customer ID', () => {
    createOrder({ customerId: '=cmd|"/c calc"!A1', items });

    const [, row] = parseLines(exportOrdersCsv());

    expect(row.split(',')[1]).toBe('"\'=cmd|""/c calc""!A1"');
  });
});
