import * as creditsService from '../services/credits.service.js';
import he from 'he';


  res.json(creditsService.getCreditAccount(req.params.customerId));
}

export function getCreditSummary(req, res) {
  const { customerId } = req.params;
  const { balances } = creditsService.getCreditAccount(customerId);
  const lines = Object.entries(balances)
    .map(([currency, amount]) => `<li>${amount.toFixed(2)} ${currency}</li>`)
    .join('');
    .map(([currency, amount]) => `<li>${amount.toFixed(2)} ${he.encode(String(currency))}</li>`)
}
  res.type('html').send(`<section class="credit-summary"><h2>Store credit for ${he.encode(String(customerId))}</h2><ul>${lines}</ul></section>`);