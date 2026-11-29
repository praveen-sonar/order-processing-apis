import * as creditsService from '../services/credits.service.js';

export function getCredits(req, res) {
  res.json(creditsService.getCreditAccount(req.params.customerId));
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

const SAFE_CUSTOMER_ID = /^[\w.@-]{1,64}$/;

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  if (!SAFE_CUSTOMER_ID.test(customerId)) {
    res.status(400).json({ error: 'Invalid customer id' });
    return;
  }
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
