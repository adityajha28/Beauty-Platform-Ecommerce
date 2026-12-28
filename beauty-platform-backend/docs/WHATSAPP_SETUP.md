# Oraya Beauty WhatsApp setup

Use the backend environment only. Keep tokens, the App Secret and verification token out of frontend bundles, logs and version control. See [.env.example](../.env.example) for the complete list. Restart the API after changing values.

## Test sender

1. In Meta's WhatsApp API Setup, select the test sender and add and verify your own WhatsApp number as a recipient.
2. Set `WHATSAPP_MODE=test`. Set both `WHATSAPP_TEST_PHONE_NUMBER_ID` and `WHATSAPP_PHONE_NUMBER_ID` to that sender's ID. Set `WHATSAPP_BUSINESS_ACCOUNT_ID` to its WhatsApp Business Account ID.
3. Store the current token in `WHATSAPP_ACCESS_TOKEN` and set `OTP_DEV_MODE=false`. Use `WHATSAPP_LANGUAGE_CODE=en_IN` and `WHATSAPP_TEMPLATE_TYPE=authentication`. Use the template names from the example environment. Replace an expired token and restart the API.
4. Enable the groups you want with `WHATSAPP_BOOKING_ENABLED`, `WHATSAPP_REMINDER_ENABLED`, `WHATSAPP_REFUND_ENABLED` and `WHATSAPP_MARKETING_ENABLED`. Set each to `true` to enable it. The optional `WHATSAPP_TEST_RECIPIENTS` list restricts queued notifications and campaigns to comma-separated numbers such as `+919876543210`. Leave it empty to rely on Meta's test recipient restrictions. Campaign preview counts cannot check Meta's recipient list.
5. Check `GET /api/auth/customer/otp-config` for `whatsappEnabled: true` and `devMode: false`. This checks local configuration only. Sign up or log in with your test number to verify delivery. The standalone `npm run whatsapp:test -- +919876543210` script sends a real message with a test code that cannot sign you in.

## Approved templates and parameter order

| Template | Values in body order after the customer name |
| --- | --- |
| oraya_login_otp | Code only, with no name. The same code goes in the copy button. |
| oraya_booking_received | Booking reference, services, date, slot |
| oraya_booking_confirmed | Booking reference, services, date, slot, total, paid, balance |
| oraya_booking_rescheduled | Booking reference, services, previous date and slot, new date and slot |
| oraya_booking_reminder | Booking reference, services, date, slot |
| oraya_booking_cancelled | Booking reference, services, date, slot |
| oraya_booking_completed | Booking reference, services, date, amount paid |
| oraya_refund_initiated | Booking reference, services, refund amount, date |
| oraya_refund_processed | Booking reference, services, refund amount, refund reference, date |
| oraya_refund_issue | Booking reference, services, refund amount |
| oraya_promotional_offer | Offer title, discount percentage, coupon code |
| oraya_new_service | Service name, description, price |

For a booking test, select WhatsApp updates during service checkout and submit a booking. Complete any required advance payment. Confirm or reschedule from Admin. The reminder is scheduled only when its send time is still in the future. The default lead time is two hours in the appointment's India time zone. A new slot invalidates old reminders. Existing bookings without consent are skipped.

Cancel an eligible test booking to check refunds. A pending gateway refund triggers the initiation message. A refund that goes directly to processed can skip initiation. Failed refunds and payments requiring manual settlement trigger the issue template. Amounts are per payment.

For campaigns, opt in during signup or in Profile. Open Admin → Offers or Services, preview WhatsApp recipients and values, then explicitly send. Use a service coupon or an available service with a description. Repeating the same campaign with unchanged content on the same India calendar day resumes or returns the existing campaign. Customers can turn off promotions in Profile.

## Webhook and production checklist

1. Set `WHATSAPP_APP_SECRET` from your Meta app's basic settings and set a random private `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Restart the API. The App Secret is used to validate signed POST bodies.
2. Route a public HTTPS callback to `/api/webhooks/whatsapp` on the API. In the Meta app's WhatsApp webhook settings, enter that URL and the same verification token. Subscribe to `messages` and `user_preferences` for the sender's account. See [Meta's webhook setup guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint).
3. Verify a consenting test recipient gets a campaign. Check the admin status after delivery, then reply STOP and verify Profile and the next preview exclude that recipient from marketing. Without a working webhook, Meta acceptance does not establish delivery and inbound opt-outs cannot be processed.
4. Before production, confirm the templates and language on the production account. Configure the production account ID, sender ID, system user token with messaging access and production webhook secrets. Keep the test sender ID separate. Set `WHATSAPP_MODE=production`, `OTP_DEV_MODE=false` and the deployment's production settings. Test delivery before enabling campaigns.
5. Keep the API worker running. It polls the existing DynamoDB ContentItems table. Test and production queues are separate. Check provider errors in the API logs. Verify ambiguous sends with Meta before manually retrying them.
