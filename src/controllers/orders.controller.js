import * as ordersService from '../services/orders.service.js';
import * as refundsService from '../services/refunds.service.js';
import { exportOrdersCsv } from '../services/export.service.js';
import { createOrderSchema, refundSchema, updateOrderSchema, validate } from '../validation/schemas.js';

export function createOrder(req, res) {
  const input = validate(createOrderSchema, req.body);
  res.status(201).json(ordersService.createOrder(input));
}

export function listOrders(req, res) {
  res.json(ordersService.listOrders());
}

export function exportOrders(req, res) {
  res.type('text/csv').attachment('orders.csv').send(exportOrdersCsv());
}

export function getOrder(req, res) {
  res.json(ordersService.getOrder(req.params.id));
}

export function updateOrder(req, res) {
  const changes = validate(updateOrderSchema, req.body);
  res.json(ordersService.updateOrder(req.params.id, changes));
}

export function createRefund(req, res) {
  const input = validate(refundSchema, req.body);
  res.status(201).json(refundsService.processRefund(req.params.id, input));
}

export function listRefunds(req, res) {
  res.json(refundsService.listRefunds(req.params.id));
}
