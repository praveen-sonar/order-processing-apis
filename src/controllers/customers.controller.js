import * as creditsService from '../services/credits.service.js';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character]);

export function getCredits(req, res) {
  res.json(creditsService.getCreditAccount(req.params.customerId));
}

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  const { balances } = creditsService.getCreditAccount(customerId);
  const lines = Object.entries(balances)
    .map(([currency, amount]) => `<li>${amount.toFixed(2)} ${escapeHtml(currency)}</li>`)
    .join('');
  res.type('html').send(`<section class="credit-summary"><h2>Store credit for ${escapeHtml(customerId)}</h2><ul>${lines}</ul></section>`);
}
