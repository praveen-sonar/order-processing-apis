const sampleItems = [
  { sku: 'KB-001', name: 'Mechanical Keyboard', quantity: 1, unitPrice: 89.99 },
  { sku: 'MS-002', name: 'Wireless Mouse', quantity: 2, unitPrice: 24.5 },
];

const operations = [
  {
    key: 'create', label: 'Create Order', method: 'POST', path: '/api/orders',
    body: { customerId: 'cust-1001', currency: 'USD', items: sampleItems },
  },
  { key: 'list', label: 'List Orders', method: 'GET', path: '/api/orders' },
  { key: 'export', label: 'Export Orders (CSV)', method: 'GET', path: '/api/orders/export' },
  { key: 'get', label: 'Get Order', method: 'GET', path: '/api/orders/:id' },
  {
    key: 'update', label: 'Update Order', method: 'PUT', path: '/api/orders/:id',
    body: { status: 'PAID' },
  },
  {
    key: 'refund', label: 'Process Refund', method: 'POST', path: '/api/orders/:id/refunds',
    body: { amount: 25.0, reason: 'Item arrived damaged', method: 'STORE_CREDIT' },
  },
  { key: 'refunds', label: 'List Refunds', method: 'GET', path: '/api/orders/:id/refunds' },
  { key: 'credits', label: 'Customer Credits', method: 'GET', path: '/api/customers/:customerId/credits' },
  {
    key: 'credit-summary', label: 'Credit Summary (HTML)', method: 'GET',
    path: '/api/customers/:customerId/credits/summary',
  },
  { key: 'health', label: 'Health', method: 'GET', path: '/api/health' },
];

// Per-operation editor state, so switching operations keeps edits.
const drafts = new Map(operations.map((op) => [op.key, op.body ? JSON.stringify(op.body, null, 2) : '']));
const pathParams = {
  id: { label: 'Order ID (path parameter :id)', placeholder: 'Create an order or load the sample scenario' },
  customerId: { label: 'Customer ID (path parameter :customerId)', placeholder: 'e.g. cust-demo' },
};
const paramValues = { id: '', customerId: 'cust-demo' };
let current = null;

const el = (id) => document.getElementById(id);
const list = el('operation-list');
const form = el('request-form');
const bodyInput = el('body');

function renderOperationList() {
  for (const op of operations) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.key = op.key;
    const method = document.createElement('span');
    method.className = `method ${op.method}`;
    method.textContent = op.method;
    const label = document.createElement('span');
    label.textContent = op.label;
    button.append(method, label);
    button.addEventListener('click', () => select(op));
    li.append(button);
    list.append(li);
  }
}

const paramsOf = (op) => [...op.path.matchAll(/:(\w+)/g)].map((match) => match[1]);
const resolvePath = (op) => op.path.replace(/:(\w+)/g, (_, name) => encodeURIComponent(paramValues[name].trim()));

function renderUrl() {
  el('url').textContent = resolvePath(current);
}

function select(op) {
  if (current) drafts.set(current.key, bodyInput.value);
  current = op;
  for (const button of list.querySelectorAll('button')) {
    button.setAttribute('aria-current', String(button.dataset.key === op.key));
  }
  const method = el('method');
  method.textContent = op.method;
  method.className = `method ${op.method}`;

  const params = el('params');
  params.replaceChildren();
  for (const name of paramsOf(op)) {
    const label = document.createElement('label');
    label.htmlFor = `param-${name}`;
    label.textContent = pathParams[name].label;
    const input = document.createElement('input');
    input.id = `param-${name}`;
    input.placeholder = pathParams[name].placeholder;
    input.value = paramValues[name];
    input.addEventListener('input', () => {
      paramValues[name] = input.value;
      renderUrl();
    });
    params.append(label, input);
  }

  const hasBody = Boolean(op.body);
  bodyInput.value = drafts.get(op.key);
  bodyInput.classList.toggle('hidden', !hasBody);
  el('body-label').classList.toggle('hidden', !hasBody);
  renderUrl();
}

function setParam(name, value) {
  paramValues[name] = value;
  const input = document.getElementById(`param-${name}`);
  if (input) input.value = value;
  renderUrl();
}

const setOrderId = (id) => setParam('id', id);

function showResponse(status, millis, data) {
  const panel = el('output').parentElement;
  const ok = status >= 200 && status < 300;
  panel.classList.toggle('success', ok);
  panel.classList.toggle('error', !ok);
  el('status').textContent = status === 0 ? 'Network error' : `${status}`;
  el('timing').textContent = `${millis.toFixed(0)} ms`;
  el('output').textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
}

async function call(method, path, body) {
  const started = performance.now();
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body,
    });
    const text = await res.text();
    let data = text;
    try {
      data = text ? JSON.parse(text) : '';
    } catch {
      // Not JSON; show it as text.
    }
    showResponse(res.status, performance.now() - started, data);
    return { status: res.status, data };
  } catch (err) {
    showResponse(0, performance.now() - started, err.message);
    return { status: 0, data: null };
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const missing = paramsOf(current).find((name) => !paramValues[name].trim());
  if (missing) {
    showResponse(0, 0, `Enter a value for :${missing} first.`);
    el('status').textContent = `Missing :${missing}`;
    return;
  }
  let body;
  if (current.body) {
    try {
      body = JSON.stringify(JSON.parse(bodyInput.value));
    } catch (err) {
      showResponse(0, 0, `The request body is not valid JSON: ${err.message}`);
      el('status').textContent = 'Invalid JSON';
      return;
    }
  }
  const { status, data } = await call(current.method, resolvePath(current), body);
  if (current.key === 'create' && status === 201) {
    setOrderId(data.id);
  }
});

el('reset-data').addEventListener('click', async () => {
  const { status } = await call('POST', '/api/admin/reset');
  if (status === 200) setOrderId('');
});

el('load-scenario').addEventListener('click', async () => {
  const order = {
    customerId: 'cust-demo',
    currency: 'USD',
    items: [
      { sku: 'TBL-100', name: 'Standing Desk Frame', quantity: 1, unitPrice: 60 },
      { sku: 'CHR-200', name: 'Desk Chair Cushion', quantity: 2, unitPrice: 20 },
    ],
  };
  const created = await call('POST', '/api/orders', JSON.stringify(order));
  if (created.status !== 201) return;
  setOrderId(created.data.id);
  setParam('customerId', order.customerId);
  const paid = await call('PUT', `/api/orders/${encodeURIComponent(created.data.id)}`, JSON.stringify({ status: 'PAID' }));
  if (paid.status === 200) {
    select(operations.find((op) => op.key === 'refund'));
  }
});

renderOperationList();
select(operations[0]);
