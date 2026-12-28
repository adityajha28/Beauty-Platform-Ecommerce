# Product store rollout

Use **Admin → Operations → Enable product store**. The switch is off for new installations and existing installations without a saved `productStoreEnabled` flag. The existing DynamoDB operations record holds all three switches. No table migration is required.

| Enable product store | Product orders | Customer experience |
| --- | --- | --- |
| Off | Either | Coming Soon at `/products`, service cart only |
| On | Paused | Customers can browse the catalogue. New orders are blocked. |
| On | Accepting orders | Existing product checkout is available. It currently supports cash on delivery. |

Service bookings have their own `servicesOpen` switch. Pause everything and Resume everything change the two ordering switches and preserve store visibility. Check the message above the store switch before turning it on. If product orders are enabled, customers can place orders immediately.

Admin catalogue management, historical order data and refund processing stay available behind their existing permissions. Turning the store off hides customer order links and order screens. It does not erase an in-memory product cart or saved wishlist. Customers on other devices receive updated settings on focus and every 30 seconds while the site is visible. The backend checks new orders without waiting for a browser refresh.

## Extending the store

- Check `useOperationsStatus().productStoreEnabled` before mounting customer product components or starting product requests. Add new customer routes to `isProductDestination` in the frontend. Set the destination link on product promotions so they are filtered when hidden.
- Use `storefront` from `src/modules/products/productStore.js` for new public catalogue routes and `await requireStore({ ordering: true })` before new product order or payment initiation. Keep verification, refunds and settlement of existing transactions independent of the launch switch.
- Keep the operations condition in the checkout transaction. A store closure during checkout should leave inventory unchanged.
- Save settings through `PUT /api/admin/operations` with the revision returned by the server. Reload on a conflict. A failed save must not update the browser's published settings.
- Test hidden, visible with orders paused, and visible with orders open in staging. Verify the booking flow in each state. Enabling this switch does not add online product payments.
