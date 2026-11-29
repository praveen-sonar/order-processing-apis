import { z } from 'zod';
import { AppError } from '../errors.js';
import { OrderStatus } from '../services/orders.service.js';
import { RefundMethod } from '../services/refunds.service.js';

const hasAtMostTwoDecimals = (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;

const money = (base) => base.refine(hasAtMostTwoDecimals, { error: 'Must have at most 2 decimal places' });

const customerId = z.string().trim().min(1).max(64);

const itemSchema = z
  .object({
    sku: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(200),
    quantity: z.number().int().positive(),
    unitPrice: money(z.number().nonnegative()),
  })
  .strict();

const items = z.array(itemSchema).min(1).max(100);

export const createOrderSchema = z
  .object({
    customerId,
    currency: z.string().regex(/^[A-Z]{3}$/, { error: 'Must be a 3-letter ISO currency code' }).default('USD'),
    items,
  })
  .strict();

export const updateOrderSchema = z
  .object({
    customerId: customerId.optional(),
    items: items.optional(),
    status: z.enum(OrderStatus).optional(),
  })
  .strict()
  .refine((changes) => Object.keys(changes).length > 0, { error: 'At least one field must be provided' });

export const refundSchema = z
  .object({
    amount: money(z.number().positive()),
    reason: z.string().trim().min(1).max(500),
    method: z.enum(RefundMethod).default(RefundMethod.ORIGINAL_PAYMENT),
  })
  .strict();

/**
 * Parses data with a schema, throwing a 400 AppError listing every issue.
 * @param {import('zod').ZodTypeAny} schema
 * @param {unknown} data
 * @returns {any} the parsed data
 */
export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
  }
  return result.data;
}
