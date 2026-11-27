# Known defect: refunds can exceed the order total

This project deliberately ships with one business-logic defect so that code analysis and testing
workflows have something real to find. This file is the only place it is documented.

## What it is

`processRefund` in `src/services/refunds.service.js` checks the requested amount against the order
total only:

```js
if (amount > order.total) {
```

It ignores the refunds that were already processed. Each refund on its own is at most the order
total, but several refunds together can add up to more than the customer paid. The data needed to
catch this is already there: every refund is stored in `order.refunds`.

## Expected vs actual

For a paid order with a total of 100.00:

| Step | Expected | Actual |
|------|----------|--------|
| Refund 80.00 | `201`, status `PARTIALLY_REFUNDED`, 20.00 left to refund | Same |
| Refund 80.00 again | `422 REFUND_EXCEEDS_ORDER_TOTAL`, only 20.00 is left | `201`, status `PARTIALLY_REFUNDED`, 160.00 refunded in total |

A related symptom: status only becomes `REFUNDED` when a single refund equals the total, so 60.00 +
40.00 leaves the order `PARTIALLY_REFUNDED` even though it is fully refunded.

## Reproduce with curl

Start the server with `npm start`, then:

```bash
B=http://localhost:3000

ID=$(curl -s -X POST $B/api/orders -H 'Content-Type: application/json' \
  -d '{"customerId":"cust-demo","items":[{"sku":"TBL-100","name":"Standing Desk Frame","quantity":1,"unitPrice":60},{"sku":"CHR-200","name":"Desk Chair Cushion","quantity":2,"unitPrice":20}]}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')

curl -s -X PUT $B/api/orders/$ID -H 'Content-Type: application/json' -d '{"status":"PAID"}'

curl -s -w '\n%{http_code}\n' -X POST $B/api/orders/$ID/refunds \
  -H 'Content-Type: application/json' -d '{"amount":80,"reason":"First refund"}'    # 201

curl -s -w '\n%{http_code}\n' -X POST $B/api/orders/$ID/refunds \
  -H 'Content-Type: application/json' -d '{"amount":80,"reason":"Second refund"}'   # 201, should be 422

curl -s $B/api/orders/$ID/refunds    # two refunds of 80, 160.00 refunded on a 100.00 order
```

Verified result on this project: both refunds return `201`, the order ends `PARTIALLY_REFUNDED`, and
`GET /refunds` lists `[80, 80]`.

## Reproduce in the UI

1. Open http://localhost:3000 and click **Load sample scenario**. This creates a 100.00 order, pays it
   and opens **Process Refund** with the order ID filled in.
2. Set the body to `{ "amount": 80, "reason": "First refund" }` and press **Send**: `201`.
3. Press **Send** again with the same body: `201` again, where `422` was expected.
4. Open **List Refunds** and press **Send**: two refunds of 80.

## Tests that expose it

Both refund suites contain a skipped test named
`rejects refund exceeding remaining refundable balance`, describing the correct behaviour:

- `tests/refunds.service.test.js`
- `tests/refunds.api.test.js`

Change `test.skip` to `test` and run `npm test`. They fail until the defect is fixed.

## The fix

Validate against what is still refundable instead of the full total, a one-line change to the check:

```js
if (amount > roundMoney(order.total - order.refunds.reduce((sum, r) => sum + r.amount, 0))) {
```

`roundMoney` is exported by `orders.service.js` and avoids floating-point leftovers such as
`19.999999999999996`. For the status to match, `resolveRefundStatus` should then compare the
cumulative refunded amount (previous refunds plus this one) with `order.total` rather than the
single amount.
