import * as creditsService from '../services/credits.service.js';

export function getCredits(req, res) {
  res.json(creditsService.getCreditAccount(req.params.customerId));
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  const { balances } = creditsService.getCreditAccount(customerId);
  const lines = Object.entries(balances)
    .map(([currency, amount]) => `<li>${amount.toFixed(2)} ${escapeHtml(currency)}</li>`)
    .join('');
  res
    .type('text/html; charset=utf-8')
    .set('Content-Security-Policy', "default-src 'none'")
    .set('X-Content-Type-Options', 'nosniff')
    .send(
      `<section class="credit-summary"><h2>Store credit for ${escapeHtml(customerId)}</h2><ul>${lines}</ul></section>`,
    );
}
