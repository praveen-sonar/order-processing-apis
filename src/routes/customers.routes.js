import { Router } from 'express';
import * as controller from '../controllers/customers.controller.js';

const router = Router();

router.get('/:customerId/credits', controller.getCredits);
router.get('/:customerId/credits/summary', controller.getCreditSummary);

export default router;
