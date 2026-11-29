import * as creditsService from '../services/credits.service.js';

export function getCredits(req, res) {
  res.json(creditsService.getCreditAccount(req.params.customerId));
}

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  const { balances } = creditsService.getCreditAccount(customerId);
  res.json({ customerId, balances });
}
