import { Link } from "react-router-dom";

const terms = {
  title: "Oraya Beauty Terms of Service",
  date: "Draft for review • Updated 27 December 2026",
  intro: (
    <>
      <p>Oraya Beauty is operated by <strong>Oraya Beauty The Home Salon</strong>, based at <strong>Plot No. 288, JayDurga Society, Ashirwaadnagar, Nagpur, Maharashtra 440030</strong>. In these terms, “we” means the operator and “you” means the person using the site. We arrange at-home beauty appointments in Nagpur, Maharashtra. The cosmetics store accepts orders only when ordering is open.</p>
      <p><strong>Before you book</strong> — Payment submits your request for approval. Check <strong>My Bookings</strong> for confirmation. You can move an eligible visit once, at least two hours ahead. Cancel at least five hours ahead for a full refund. All times are Indian Standard Time.
</p>
    </>
  ),
  sections: [
    {
      title: "1. Your account",
      content: (
        <>
          <p>You must be at least 18 and legally able to enter a contract to create an account, book or order. By accepting these terms you agree to follow them. Our <Link to="/privacy">Privacy Policy</Link> explains what happens to your information.</p>
          <p>Use a mobile number you control and keep your WhatsApp sign-in code private. Tell us promptly if someone else gains access. Keep your name, phone number, address and access instructions accurate. If you arrange a visit or delivery for another adult, obtain their permission before sharing their details. The person receiving a service must agree to it and may ask to stop at any time.</p>
        </>
      ),
    },
    {
      title: "2. Choosing services and booking a visit",
      content: (
        <>
          <p>Check the service description, quantity, package selections and exclusions before paying. A custom package includes the options in your booking summary. A cart or wishlist does not reserve a price, professional, product or time. Service durations are estimates.</p>
          <p>Choose a saved address within our service area and an available slot at least one hour away. We may pause new bookings or close unavailable slots. During payment we hold a slot for up to ten minutes, ending no later than one hour before the visit. An expired hold releases the slot.</p>
          <p>After we verify any advance due, your request normally shows <strong>Awaiting approval</strong>. It becomes a confirmed appointment when the status changes to <strong>Confirmed</strong>. Keep your booking reference. If money leaves your account but the booking is missing, check My Bookings and contact us with the payment reference before paying again.</p>
        </>
      ),
    },
    {
      title: "3. Prices, offers and payment",
      content: (
        <>
          <p>Prices are in Indian rupees. Check the final breakdown for discounts, any convenience charge and the total. Offers depend on the items, eligibility conditions and validity shown. We recheck the price and offer at checkout. Review any change before submitting. Additional work requires your agreement to its scope and price.</p>
          <p>For a paid appointment, choose an advance of 25% to 100% through Razorpay. Each online instalment must be at least ₹1. Your advance counts towards the total. Pay any remaining balance online through your booking or choose cash on arrival. Choosing cash leaves the balance due until collected. The full balance must be settled before work starts. Check that your payment is recorded and report discrepancies to support.</p>
        </>
      ),
    },
    {
      title: "4. Moving an appointment",
      content: (
        <>
          <p>Open <strong>My Bookings</strong>, choose the appointment and select <strong>Reschedule</strong>. You may move a pending, awaiting-approval or confirmed appointment once, with at least two hours remaining. Choose another available slot from today through seven days from today. The new slot must meet the booking lead time. Check the updated date and time after saving. Cancellation deadlines then use that new appointment time.</p>
        </>
      ),
    },
    {
      title: "5. Cancellations and money back",
      content: (
        <>
          <p>Open <strong>My Bookings</strong>, select the appointment, choose a reason and review the refund before confirming. You can cancel while the appointment is pending, awaiting approval, confirmed or marked arrived. Once work starts, contact support about any issue with the service.</p>
          <div className="legal-table" tabIndex={0} role="region" aria-label="Cancellation refunds">
            <table><thead><tr><th scope="col">When you cancel</th><th scope="col">Amount returned</th></tr></thead><tbody>
              <tr><td>Five hours or more before the appointment</td><td>Everything you have paid for that booking</td></tr>
              <tr><td>Less than five hours before the appointment, including after arrival but before work begins</td><td>Everything paid less a single deduction of up to ₹100, capped at the amount paid</td></tr>
            </tbody></table>
          </div>
          <p>We apply the deduction to online payments first, then to cash already collected. We never charge an unpaid balance as a cancellation fee. For example, if you paid ₹250 towards a ₹1,000 appointment and cancel three hours before it starts, your refund is ₹150 and nothing further is due.</p>
          <p>If we cannot fulfil a visit, we will offer a new time where possible. You can decline it. If we cancel, we return everything paid without a deduction. <strong>Late cancellation compensation.</strong> If we cancel a confirmed appointment on our own initiative with less than five hours remaining, including after arrival but before work begins, we pay you an additional amount equal to the lower of ₹100 and the amount you paid. For example, if you paid ₹250, you receive a ₹250 refund plus ₹100 in compensation. We arrange compensation separately by UPI or bank transfer. Check My Bookings for its status. If our failure to provide the agreed service caused your cancellation, contact us for review of any deduction.</p>
          <p>We send eligible online refunds through the payment provider to the original payment method. Separate instalments may appear as separate credits. A verified late or duplicate payment that could not be applied is returned in full. Cash returns and certain small or unsuccessful refunds require manual handling. We process accepted refunds within applicable legal time limits. Bank posting times vary. Contact us with your booking reference if a credit is missing.</p>
        </>
      ),
    },
    {
      title: "6. During your home visit",
      content: (
        <>
          <p>Please provide safe access, a clean workspace, reasonable privacy and any facilities listed for the service. Keep pets away from the work area. Both you and the professional may stop a visit if conditions are unsafe. Harassment, threats, unwanted contact and recording without permission are unacceptable. Report safety concerns promptly. We will review what happened, the work completed and any refund due.</p>
          <p>Beauty services are cosmetic. Tell the professional privately about relevant allergies, sensitivities or recent treatments before work begins. Ask about ingredients and any required patch test. A professional may decline an unsuitable treatment. If you experience discomfort, ask them to stop. Results vary, and you retain your rights if the service is deficient or differs from what was agreed.</p>
        </>
      ),
    },
    {
      title: "7. Cosmetics orders, delivery and returns",
      content: (
        <>
          <p>When the store is open, product orders use a separate checkout with cash on delivery. We check stock when you submit. Delivery costs ₹49 for an item subtotal below ₹499 before coupon discounts and is free from ₹499. Check your address, delivery estimate and total before ordering. Follow progress in <strong>My Orders</strong>. Contact support promptly to request a change or cancellation so we can check whether dispatch can still be stopped.</p>
          <p>If an item is wrong, damaged, defective, expired, spurious, different from its description or delivered late, contact us with the order number and a description. Keep the packaging and batch details if available. Photos can help us investigate. We will explain return collection and arrange the replacement or refund due, including applicable delivery costs. For cash payments we will agree a safe repayment method with you. For a change of mind, check any return conditions shown before purchase and contact us before opening the seal. Hygiene restrictions cannot remove your legal remedies.</p>
        </>
      ),
    },
    {
      title: "8. Reviews and site use",
      content: (
        <>
          <p>Share honest first-hand feedback. Leave out private contact details, medical information, abusive material and content you have no right to publish. We moderate reviews and may decline or remove spam, misleading content or material that violates these terms. You keep ownership and allow us to display your approved review, name and rating on the site without payment. Contact us to request correction or removal.</p>
          <p>Our branding, images, descriptions and software belong to us or our licensors. Respect those rights. Do not impersonate others, interfere with the site, misuse offers or payments, or access another person's records. We may restrict access to protect people or investigate misuse. Contact support to challenge a restriction or obtain help with an outstanding transaction.</p>
        </>
      ),
    },
    {
      title: "9. Problems, complaints and legal rights",
      content: (
        <>
          <p>If a visit is missed, incomplete or unsatisfactory, tell us what happened and what would resolve it. We will review the booking and discuss an appropriate remedy, which may include completing the work, a repeat service or a refund. You may report an issue even after the booking shows <strong>Completed</strong>.</p>
          <p>Email <strong><a href="mailto:support@orayabeauty.in">support@orayabeauty.in</a></strong> or contact us by phone or <a href="https://wa.me/919272473557">WhatsApp</a> at <strong><a href="tel:+919272473557">+91 92724 73557</a></strong>. Include your booking or order reference if available. Never send an OTP, PIN or card security code.</p>
          <p><strong>Grievance officer</strong> — Rahul Prakash Takwat, Manager, Oraya Beauty The Home Salon, Plot No. 288, JayDurga Society, Ashirwaadnagar, Nagpur, Maharashtra 440030. You can reach him through the support email or phone number listed here. We will acknowledge consumer complaints within 48 hours and address them within one month of receipt.</p>
          <p>Indian law governs these terms. You may approach any consumer commission, court or authority with jurisdiction. Nothing here limits liability or remedies that cannot lawfully be limited. If one provision is unenforceable, the remaining provisions continue to apply.</p>
        </>
      ),
    },
    {
      title: "10. Updates",
      content: (
        <>
          <p>We will date revised terms and bring material changes to your attention before they take effect. The terms accepted for an existing transaction continue to govern it unless the law requires a change or you agree otherwise.</p>
        </>
      ),
    },
  ],
};

export default terms;
