# Service payments and appointments

## Booking references

Customers and staff see a permanent reference such as `ORA-20261127-0001`: the booking creation date in IST followed by a daily sequence. The backend allocates numbers atomically using the existing platform settings table. Failed or competing checkouts can leave gaps; numbers are never reused. Rescheduling does not change the reference.

The stored `bookingReference` is separate from the internal `id` used by API routes, checkout retries, slot locks, and payment records. Existing bookings receive a reference when first opened or listed. That backfill uses the booking's version guard so concurrent payment and status changes are preserved. No table migration is required. Customer search accepts either reference or internal ID, and booking CSV exports use the readable reference.

## Run a Razorpay test payment locally

1. In the backend's ignored `.env`, set `RAZORPAY_KEY_ID` to your `rzp_test_...` key ID and `RAZORPAY_KEY_SECRET` to its matching test secret. Supply these on the backend only. Checkout receives the public key ID when it opens.
2. Enable automatic capture in the Razorpay test dashboard. For webhook testing, expose the local backend (normally port 5000) through a public HTTPS tunnel. In Razorpay Test Mode, register `https://<your-tunnel>/api/payments/razorpay/webhook` for `payment.captured`. Choose a webhook secret and put the same value in `RAZORPAY_WEBHOOK_SECRET`. For a local test without a tunnel, the Checkout callback verifies a completed payment. **Already paid? Check payment** can recover the status if the browser closed. Deploy the webhook for unattended recovery.
3. Start DynamoDB Local and run `npm.cmd run db:setup` from the backend on a new device. Existing installations use the existing tables. Restart the backend with `npm.cmd run dev` and run `npm.cmd start` from the frontend.
4. Sign in as a customer, choose a service and a saved address, then pick a slot. For a ₹1,000 service at 25%, Checkout should ask for ₹250. Complete the simulated payment. Checkout opens that appointment's details with ₹250 paid online and ₹750 due.
5. Open **Admin → Bookings → Manage booking** and choose **Approve booking**. The customer sees **Awaiting admin approval** until this step succeeds. From the confirmed appointment, choose **Pay ₹750.00 in cash on arrival**. Give the professional the cash before the service starts. Admin sees the preference in **Manage booking**. Choose **Mark professional arrived**, then **Mark cash payment received** after collection. Use **Start service** and **Mark service completed** to finish the appointment. The customer then sees **Finished**. To test online settlement, pay the balance on the appointment page after approval. A fully prepaid appointment has zero due and offers neither collection action.
6. Test user cancellation on a future booking and check the estimated refund before confirming. The booking, admin details and profile refund history reflect the stored refund. Keep the backend running for the refund worker. Use the Razorpay **Test Mode** dashboard to compare the payment and refund references.

[Razorpay Standard Checkout and test payment methods](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) · [Refund API and retry semantics](https://razorpay.com/docs/api/refunds/create-normal/)

## Booking rules

Set the travel allowance in **Admin → Operations → Service booking convenience charge** and select **Save charge**. The default is ₹0. Enter ₹0 again to remove the charge from future appointments. Each booking stores its original charge, including for packages and rescheduled visits.

| Action | Rule |
| --- | --- |
| Reserve | Appointments use Asia/Kolkata. Display and checkout require at least one hour of lead time. A pending checkout holds its slot for up to ten minutes, ending sooner at the one-hour cutoff. |
| Confirm | The backend discounts the service subtotal, adds one convenience charge per appointment, and accepts 25–100% of the resulting total. The advance rounds up to the next paise. Both paid and zero-total bookings await admin approval before confirmation. |
| Arrive and start | Admin marks arrival. The customer can pay the balance online or admin can mark cash received after counting it. Start service separately and mark it completed when finished. Customers see **Finished**. Online or fully prepaid appointments can start after the booking shows zero due. |
| Customer cancellation | At least five hours before the current slot (IST), refund all payments. With less than five hours left, deduct ₹100 once, capped at the amount collected. Apply the deduction to online payments first, then to any cash received. Customers can cancel until service starts. |
| Admin cancellation | Cancelling before service starts releases the slot and returns the full online prepayment. |
| Admin reschedule | In booking details, choose an available replacement slot and optionally explain the change. This preserves the customer's own reschedule allowance. |
| Customer reschedule | Only the owner can move a booking, once. The current slot must be at least two hours away. The replacement must pass the one-hour booking rule and fall on or before the seventh calendar day from today in IST. The slot swap, payment preservation and reschedule count commit together. |

## Persistence and operations

Both instalments use server-created INR orders with integer paise amounts. The booking version prevents concurrent payment, cash, cancellation and slot changes from overwriting each other. A signed webhook or a verified Checkout callback can apply the same capture once. A captured payment that arrives after the hold was lost, or after the amount was settled in cash, is queued for a full refund. Quote eligibility and slot ownership are checked during confirmation. Expired holds can be claimed immediately through DynamoDB conditions, independently of cleanup timing.

The customer selects a reason from `actions.cancellationReasons`. Send its `reasonCode` and, for `other`, a nonblank `reason` of up to 300 characters. Include `expectedRefundPaise` (online), `expectedCashRefundPaise` and `expectedFeePaise` from the displayed quote. If the amounts change, refresh the booking and ask the customer to confirm again. Admin bookings and the CSV export include the saved reason and fee.

Cancellation commits the refund amounts, history and pending jobs in one transaction. The backend polls pending jobs, uses a stable Razorpay idempotency key for each payment, and persists the provider's pending, processed or failed state. If Razorpay returns a terminal failure, or the individual refund is below the provider's ₹1 minimum, admin details allow the operator to record the reference after returning the funds manually. Previously paid legacy bookings without a verified provider transaction use the same manual settlement procedure.

The default server starts a refund worker when gateway keys are configured. Across multiple web replicas, set `BOOKING_REFUND_WORKER=false` on replicas that should only serve HTTP and leave at least one running with the worker enabled. The pending-job query pages through one collection and does not scan booking history. Monitor queued-job age, provider failures and webhook delivery before increasing volume. Use separate credentials, webhook secrets and table prefixes for staging and production.

## Cache assessment

DynamoDB is sufficient for local testing and an initial single-instance deployment. Booking locks, captured amounts, balances, cash receipts, refunds, coupon usage and the reschedule counter require transactional storage. A stale value in any of these paths can accept an invalid booking or collect the wrong amount.

The first shared state to address when adding API replicas is rate limiting. The current Express limiters keep counters in process memory. Use a shared Redis/Valkey counter store or enforce equivalent limits at a shared gateway. This applies particularly to OTP requests and verification, login, and booking/payment attempts.

The home page fans out to public catalog and CMS endpoints, and unfiltered service/product catalogs scan their tables. If repeated reads or latency become material, cache public catalog/category data, banners, footer and approved reviews briefly at the CDN or in a shared cache. Invalidate on admin edits and review moderation. Keep per-user discounts, bookings, contact details and financial data out of shared response caches. Admin overview endpoints currently read entire activity tables; indexed pagination and incremental summaries are the appropriate first changes there. No traffic measurements were provided.

