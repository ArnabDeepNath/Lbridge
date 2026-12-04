# LBridge data protection and incident response policy

Owner: L-Beauty / LBridge development team · Effective: 4 December 2026 · Review: every 12 months, or after any incident or major change.

This policy covers the LBridge app (public, installed by brands) and the private L-Beauty Order Bridge app, which share one server and database. It is the basis for the answers given in Shopify's protected customer data form.

## 1. What personal data we process, and why

| Data | Why | Where it comes from |
|---|---|---|
| Customer first and last name, shipping address, phone | To create the brand's copy of an L-Beauty order so the brand can ship it | L-Beauty's Shopify order |
| Customer email | Not used (only if `SHARE_CUSTOMER_EMAIL` is switched on, which it is not by default) | |
| Order details (items, quantities, prices, status, tracking) | Routing, fulfilment sync and L-Beauty's reconciliation | Shopify orders |

We do not sell personal data, use it for marketing, profiling or automated decisions, or use it to train AI. Merchants are told all of this in the privacy policy (`/privacy`) and terms (`/terms`).

## 2. Retention

- Customer name, address and phone are stored only in the order's transfer record, and only until the brand's order has been created. They are then deleted (`transferInput` set to null).
- A daily clean-up (`purgeCustomerDetails`) deletes them from any order that is finished or cancelled, and from orders still waiting or failed after 30 days (`CUSTOMER_DATA_RETENTION_DAYS`).
- Shopify's data-deletion requests (`customers/redact`, `shop/redact`) are handled automatically by the compliance webhook.
- Order records without customer details are kept for L-Beauty's accounting. CSV exports never include customer details.

## 3. Encryption and backups

- In transit: all traffic uses HTTPS/TLS (Vercel), and the database connection uses TLS (`sslmode=require`).
- At rest: the database is Vercel Postgres (Neon), which encrypts stored data and its backups with AES-256.
- Backups are the provider's encrypted point-in-time backups. We do not keep copies of the database anywhere else.

## 4. Test and production separation

- Production uses its own database, configured only in Vercel's Production environment.
- Local development uses a separate local or development database and Shopify development stores. Production data is never copied into development or test environments.
- App review and testing happen on development stores, whose orders are marked TEST.

## 5. Data loss prevention

- Collect the minimum (section 1) and delete it early (section 2).
- Customer details are never written to logs, CSV exports or error messages.
- Secrets (API keys, database URL) live only in Vercel environment variables, never in code or chat.
- The repository is private, and Dependabot keeps dependencies patched.

## 6. Access control

- Only named team members have access to Vercel, the database, GitHub and the Shopify Partner and Dev Dashboards. Access is removed the day someone leaves the project.
- Every such account must use a unique strong password (at least 12 characters, from a password manager) and two-factor authentication.
- The app has no staff screens that show customer details. Its dashboard outside Shopify is protected by `DASHBOARD_PASSWORD`.

## 7. Logging

- Every use of customer details is recorded per order in the `OrderEvent` log (for example `TRANSFER_OK` when the brand's order is created with the address), with a timestamp.
- Vercel keeps request and function logs. Vercel and Neon keep audit logs of team member actions (deploys, settings, database access).

## 8. Security incident response

1. **Detect and report:** anyone who suspects a breach (leaked key, unexpected access, data exposure) tells the project owner immediately at support@latinasinbeauty.org.
2. **Contain (same day):** rotate the affected secrets (Shopify API secret, database password, `DASHBOARD_PASSWORD`, `CRON_SECRET`), revoke suspicious sessions, and pause the queue if needed.
3. **Assess:** use the logs in section 7 to work out what data, which stores and which period were affected.
4. **Notify:** tell Shopify, and affected merchants, without undue delay and within 72 hours of confirming a breach involving personal data, and meet any legal notification duties.
5. **Fix and review:** fix the root cause, write a short post-incident note, and update this policy.

Contact for privacy and security: support@latinasinbeauty.org
