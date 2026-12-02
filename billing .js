const Stripe = require("stripe");

// Stripe is created only when the key exists, so the app still starts
// before billing is configured.
let stripeClient = null;
function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  if (!stripeClient) stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  return stripeClient;
}

const APP_URL = () => process.env.APP_URL || "http://localhost:3000";

function registerBillingRoutes(app, { pool, requireAuth }) {
  app.post("/api/billing/checkout", requireAuth, async (req, res) => {
    const stripe = getStripe();
    if (!stripe || !process.env.STRIPE_PRICE_ID) {
      return res.status(503).json({ error: "Billing is not configured yet." });
    }
    try {
      const { rows } = await pool.query("SELECT stripe_customer_id FROM users WHERE id = $1", [req.user.id]);
      let customerId = rows[0]?.stripe_customer_id;

      if (!customerId) {
        const customer = await stripe.customers.create({
          email: req.user.email,
          metadata: { user_id: req.user.id }
        });
        customerId = customer.id;
        await pool.query("UPDATE users SET stripe_customer_id = $1 WHERE id = $2", [customerId, req.user.id]);
      }

      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
        success_url: `${APP_URL()}/?billing=success`,
        cancel_url: `${APP_URL()}/?billing=cancel`,
        client_reference_id: req.user.id
      });

      return res.json({ url: session.url });
    } catch (error) {
      console.error("Checkout error:", error);
      return res.status(500).json({ error: "Could not start checkout." });
    }
  });

  app.post("/api/billing/portal", requireAuth, async (req, res) => {
    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ error: "Billing is not configured yet." });
    try {
      const { rows } = await pool.query("SELECT stripe_customer_id FROM users WHERE id = $1", [req.user.id]);
      const customerId = rows[0]?.stripe_customer_id;
      if (!customerId) return res.status(400).json({ error: "No subscription found for this account." });

      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: APP_URL()
      });
      return res.json({ url: session.url });
    } catch (error) {
      console.error("Portal error:", error);
      return res.status(500).json({ error: "Could not open the billing portal." });
    }
  });
}

// server.js mounts this with express.raw() BEFORE express.json().
function billingWebhookHandler(pool) {
  return async (req, res) => {
    const stripe = getStripe();
    if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).end();

    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET);
    } catch (error) {
      return res.status(400).send(`Webhook signature check failed: ${error.message}`);
    }

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object;
          await pool.query(
            "UPDATE users SET plan = 'pro', stripe_customer_id = $1, stripe_subscription_id = $2 WHERE id = $3",
            [session.customer, session.subscription, session.client_reference_id]
          );
          break;
        }
        case "customer.subscription.updated": {
          const sub = event.data.object;
          const active = ["active", "trialing"].includes(sub.status);
          await pool.query(
            "UPDATE users SET plan = $1, stripe_subscription_id = $2 WHERE stripe_customer_id = $3",
            [active ? "pro" : "free", sub.id, sub.customer]
          );
          break;
        }
        case "customer.subscription.deleted": {
          const sub = event.data.object;
          await pool.query(
            "UPDATE users SET plan = 'free', stripe_subscription_id = NULL WHERE stripe_customer_id = $1",
            [sub.customer]
          );
          break;
        }
        default:
          break;
      }
      return res.json({ received: true });
    } catch (error) {
      console.error("Webhook handler error:", error);
      return res.status(500).end();
    }
  };
}

module.exports = { registerBillingRoutes, billingWebhookHandler };
