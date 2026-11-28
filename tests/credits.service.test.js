import * as repository from '../src/repositories/credits.repository.js';
import { getCreditAccount, issueCredit } from '../src/services/credits.service.js';

const credit = (overrides = {}) => ({
  customerId: 'c1',
  currency: 'USD',
  amount: 10,
  orderId: 'order-1',
  refundId: 'refund-1',
  ...overrides,
});

beforeEach(() => {
  repository.reset();
});

describe('issueCredit', () => {
  test('stores a ledger entry with an ID and timestamp', () => {
    const entry = issueCredit(credit());
    expect(entry).toMatchObject(credit());
    expect(entry.id).toEqual(expect.any(String));
    expect(entry.createdAt).toEqual(expect.any(String));
    expect(getCreditAccount('c1').entries).toEqual([entry]);
  });

  test('returns copies that do not change the stored entry', () => {
    const entry = issueCredit(credit());
    entry.amount = 999;
    expect(getCreditAccount('c1').entries[0].amount).toBe(10);
  });
});

describe('getCreditAccount', () => {
  test('returns an empty account for a customer without credit', () => {
    expect(getCreditAccount('nobody')).toEqual({ customerId: 'nobody', balances: {}, entries: [] });
  });

  test('sums balances per currency, rounded to 2 decimals', () => {
    issueCredit(credit({ amount: 10.1 }));
    issueCredit(credit({ amount: 20.2 }));
    issueCredit(credit({ currency: 'EUR', amount: 5 }));
    expect(getCreditAccount('c1').balances).toEqual({ USD: 30.3, EUR: 5 });
  });

  test('keeps customers separate', () => {
    issueCredit(credit());
    issueCredit(credit({ customerId: 'c2', amount: 7 }));
    expect(getCreditAccount('c1').balances).toEqual({ USD: 10 });
    expect(getCreditAccount('c2').balances).toEqual({ USD: 7 });
  });
});
