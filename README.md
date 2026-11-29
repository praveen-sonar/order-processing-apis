# Order Processing APIs

A small REST API for creating orders, updating them and processing refunds, with an in-memory store
and a browser UI for calling every endpoint with sample JSON. It is a demo project for code analysis
and testing workflows, so it is intentionally small.

## Requirements

- Node.js 20+ (`.nvmrc` pins 20)

## Setup and run

```bash
npm install
npm start          # http://localhost:3000 (set PORT to change)
npm run dev        # same, restarting on file changes (node --watch)
```

Open http://localhost:3000 for the demo UI. Two demo orders are loaded on start; set `SEED=false` to
start empty.

## Tests

```bash
npm test               # Jest + Supertest
npm run test:coverage  # with a coverage report (85% threshold on src/)
```

Jest runs the ESM sources directly through `--experimental-vm-modules`, so there is no build or
Babel step. Each test resets the in-memory store.

## Demo UI

- Pick an operation on the left, edit the path parameters and JSON body, and press **Send**.
- The response panel shows the status code, response time and the JSON body (green for 2xx, red otherwise).
- Creating an order fills its ID into the other operations; the customer ID defaults to `cust-demo`.
- **Load sample scenario** creates an order worth 100.00 and pays it, so refunds can be tried right away.
- **Reset demo data** clears the store and reloads the seed orders.

## Domain

```text
Order {
  id, customerId, currency ("USD" by default),
  items: [{ sku, name, quantity, unitPrice }],
  total,            // computed server-side: sum(quantity * unitPrice), rounded to 2 decimals
  status,           // CREATED | PAID | PARTIALLY_REFUNDED | REFUNDED | CANCELLED
  refunds: [{ id, amount, reason, method, createdAt }],   // method: ORIGINAL_PAYMENT | STORE_CREDIT
  createdAt, updatedAt
}

CreditEntry {      // store credit issued by a STORE_CREDIT refund
  id, customerId, currency, amount, orderId, refundId, createdAt
}
```

Status changes through `PUT`: `CREATED -> PAID` and `CREATED -> CANCELLED`. Refunds move a paid order
to `PARTIALLY_REFUNDED` or `REFUNDED`.

## API reference

All errors use the same body:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed", "details": [ ... ] } }
```

| Status | When |
|--------|------|
| 200 / 201 | Success / created |
| 400 | Invalid JSON or failed validation (`details` lists each issue) |
| 404 | Unknown order or route |
| 409 | Invalid status transition, modifying a non-CREATED order, refunding an order that is not paid |
| 422 | Cumulative refunds would exceed the order total |

### Health

```bash
curl http://localhost:3000/api/health
# {"status":"ok","service":"order-processing-apis"}
```

### Create an order: `POST /api/orders`

`quantity` must be a positive integer and `unitPrice` a number >= 0 with at most 2 decimals. Unknown
fields (such as `total` or `status`) are rejected.

```bash
curl -X POST http://localhost:3000/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"customerId":"cust-1001","currency":"USD","items":[{"sku":"KB-001","name":"Mechanical Keyboard","quantity":1,"unitPrice":89.99}]}'
```

### List orders: `GET /api/orders`

```bash
curl http://localhost:3000/api/orders
```

### Export orders as CSV: `GET /api/orders/export`

Downloads every order, oldest first, as `orders.csv` (`text/csv`, CRLF line endings, header row
included). Columns: `id, customerId, currency, status, itemCount, total, refundedTotal, createdAt,
updatedAt`. `itemCount` is the sum of item quantities and `refundedTotal` the sum of processed
refunds. Text that a spreadsheet would treat as a formula (starting with `=`, `+`, `-`, `@`, tab or
carriage return) is prefixed with `'`.

```bash
curl -OJ http://localhost:3000/api/orders/export
```

### Get an order: `GET /api/orders/:id`

```bash
curl http://localhost:3000/api/orders/<orderId>
```

### Update an order: `PUT /api/orders/:id`

Any of `customerId`, `items` and `status`. `customerId` and `items` can only change while the order is
`CREATED`, and the total is recomputed.

```bash
curl -X PUT http://localhost:3000/api/orders/<orderId> \
  -H 'Content-Type: application/json' -d '{"status":"PAID"}'
```

### Process a refund: `POST /api/orders/:id/refunds`

`amount` must be positive with at most 2 decimals; `reason` is required. `method` is optional:
`ORIGINAL_PAYMENT` (default) pays the money back, `STORE_CREDIT` adds the amount to the customer's
store credit in the order's currency instead. A refund of more than 50% of the order total is
always issued as `STORE_CREDIT`, whatever `method` was requested; the stored refund's `method` shows
which one was used. Returns `201` with `{ refund, order }`, plus `credit`
(the new credit entry) for store-credit refunds.

```bash
curl -X POST http://localhost:3000/api/orders/<orderId>/refunds \
  -H 'Content-Type: application/json' -d '{"amount":25.00,"reason":"Item arrived damaged"}'

curl -X POST http://localhost:3000/api/orders/<orderId>/refunds \
  -H 'Content-Type: application/json' -d '{"amount":25.00,"reason":"Item arrived damaged","method":"STORE_CREDIT"}'
```

### List refunds: `GET /api/orders/:id/refunds`

```bash
curl http://localhost:3000/api/orders/<orderId>/refunds
```

### Customer credit: `GET /api/customers/:customerId/credits`

Returns `{ customerId, balances, entries }`: the store-credit balance per currency and the credit
entries, oldest first. A customer without credit gets empty `balances` and `entries`.

```bash
curl http://localhost:3000/api/customers/cust-demo/credits
# {"customerId":"cust-demo","balances":{"USD":25},"entries":[...]}
```

### Credit summary: `GET /api/customers/:customerId/credits/summary`

Returns `{ customerId, balances }` as JSON, with the customer's store-credit balance per currency.
A customer without credit gets an empty `balances` object.

```bash
curl http://localhost:3000/api/customers/cust-demo/credits/summary
# {"customerId":"cust-demo","balances":{"USD":25}}
```

### Reset demo data: `POST /api/admin/reset`

Clears the store and store credit, and reloads the seed orders. Demo only, there is no authentication.

```bash
curl -X POST http://localhost:3000/api/admin/reset
```

## Project structure

```text
order-processing-apis/
  src/
    app.js                           Express app (exported for tests)
    server.js                        starts the server on PORT or 3000
    errors.js                        AppError and helpers
    routes/orders.routes.js          /api/orders routes
    routes/customers.routes.js       /api/customers credit routes
    controllers/orders.controller.js request parsing and responses
    controllers/customers.controller.js credit responses
    services/orders.service.js       totals, status transitions, order CRUD
    services/refunds.service.js      refund rules
    services/export.service.js       CSV export of orders
    services/credits.service.js      store credit issue and balances
    repositories/orders.repository.js in-memory Map store with reset()
    repositories/credits.repository.js in-memory credit ledger
    validation/schemas.js            Zod schemas and validate()
    middleware/errorHandler.js       404 and error-to-JSON handling
    seed.js                          demo orders
  public/                            demo UI (index.html, app.js, styles.css)
  tests/                             Jest + Supertest suites
  DEFECT.md                          the known defect kept for the demo
```
