import { randomUUID } from 'node:crypto';
import * as repository from '../repositories/credits.repository.js';
import { roundMoney } from './orders.service.js';

/**
 * Adds store credit to a customer's account.
 * @param {{customerId: string, currency: string, amount: number, orderId: string, refundId: string}} credit
 * @returns {object} the stored ledger entry
 */
export function issueCredit({ customerId, currency, amount, orderId, refundId }) {
  return repository.addEntry({
    id: randomUUID(),
    customerId,
    currency,
    amount,
    orderId,
    refundId,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Credit balances per currency and the ledger entries of a customer. A customer without
 * credit gets an empty account.
 * @param {string} customerId
 * @returns {{customerId: string, balances: Record<string, number>, entries: object[]}}
 */
export function getCreditAccount(customerId) {
  const entries = repository.findByCustomer(customerId);
  const balances = {};
  for (const { currency, amount } of entries) {
    balances[currency] = roundMoney((balances[currency] ?? 0) + amount);
  }
  return { customerId, balances, entries };
}
