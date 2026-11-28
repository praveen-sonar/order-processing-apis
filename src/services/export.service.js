import { listOrders, roundMoney } from './orders.service.js';

export const CSV_COLUMNS = Object.freeze([
  'id',
  'customerId',
  'currency',
  'status',
  'itemCount',
  'total',
  'refundedTotal',
  'createdAt',
  'updatedAt',
]);

// Spreadsheet apps evaluate cells starting with these characters as formulas.
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Formats a value as one CSV field (RFC 4180). Strings that a spreadsheet would read as a
 * formula are prefixed with a single quote to prevent CSV injection.
 * @param {string|number} value
 * @returns {string}
 */
export function toCsvField(value) {
  if (typeof value === 'number') {
    return String(value);
  }
  const text = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * One CSV row per order, as listed by listOrders.
 * @param {object} order
 * @returns {(string|number)[]} values in CSV_COLUMNS order
 */
function toRow(order) {
  return [
    order.id,
    order.customerId,
    order.currency,
    order.status,
    order.items.reduce((count, item) => count + item.quantity, 0),
    order.total,
    roundMoney(order.refunds.reduce((sum, refund) => sum + refund.amount, 0)),
    order.createdAt,
    order.updatedAt,
  ];
}

/**
 * Exports all orders, oldest first, as CSV with a header row.
 * @returns {string} CSV text with CRLF line endings
 */
export function exportOrdersCsv() {
  const rows = [CSV_COLUMNS, ...listOrders().map(toRow)];
  return rows.map((row) => row.map(toCsvField).join(',')).join('\r\n') + '\r\n';
}
