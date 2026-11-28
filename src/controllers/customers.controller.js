import * as creditsService from '../services/credits.service.js';
import { escape } from 'html-escaper';

export function getCredits(req, res) {
  res.json(creditsService.getCreditAccount(req.params.customerId));
}

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  const { balances } = creditsService.getCreditAccount(customerId);
  const lines = Object.entries(balances)
    .map(([currency, amount]) => `<li>${amount.toFixed(2)} ${currency}</li>`)
    .join('');
  res.send(`<section class="credit-summary"><h2>Store credit for ${escape(customerId)}</h2><ul>${lines}</ul></section>`);
}
