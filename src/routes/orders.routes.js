import { Router } from 'express';
import * as controller from '../controllers/orders.controller.js';

const router = Router();

router.post('/', controller.createOrder);
router.get('/', controller.listOrders);
router.get('/:id', controller.getOrder);
router.put('/:id', controller.updateOrder);
router.post('/:id/refunds', controller.createRefund);
router.get('/:id/refunds', controller.listRefunds);

export default router;
