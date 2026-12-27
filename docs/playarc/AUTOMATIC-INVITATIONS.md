# Automatic account invitations

Administrator and captain account creation now automatically sends the setup email. There is no tester-recipient allowlist. Account email addresses still pass the existing request validation, and only authorized administrators can provision accounts or resend their invitations. Anonymous sending and cross-tenant sending remain prohibited.

The account and its expiring, single-use invitation are committed first. The provisioning controller then sends that same invitation through the existing Resend integration and includes `emailStatus` in its response. It does not create a second token for the automatic send. A stable initial-delivery idempotency key is based on the account ID.

The creation screen shows the email result. A successful creation with a delivery failure preserves the account and its manual setup link, and shows that email needs attention. **Resend setup email** is an optional recovery action; creating an account no longer requires that second click. An explicit resend issues a replacement token and invalidates the previous link. There is no automatic retry on provider timeout because the provider may already have accepted the message. Provider acceptance is recorded separately from inbox receipt.

Email remains enabled with the existing sender/API key and HTTPS origin. Database passwords, JWT secret, existing account passwords, domain settings and persistent volumes are unchanged. The obsolete allowlist setting is no longer read or passed to the backend. The existing external notification queue remains a separate account notice; it does not deliver activation links.

The frontend allows 30 seconds for provisioning/resend requests to accommodate the bounded email call. This is synchronous delivery after commit, not a durable email worker: if the application process stops after account commit but before delivery, an authorized administrator must resend. Production release security blockers recorded in the deployment report remain unchanged.

## Verification

- The backend's 25 focused tests passed: arbitrary valid recipients, disabled delivery, provider rejection, invitation validation, automatic administrator/captain sends, failed provisioning without email, CSRF, role/tenant access and the existing settings contract. [Test summary](evidence/automatic-email-tests.json).
- Backend and frontend production images built successfully. The frontend production build includes TypeScript validation; a separate lint check runs before deployment.
- [Live verification](evidence/automatic-invitations-live.json) confirms that Resend accepted the missing existing-account invitation and an actual creation-only automatic send to a Gmail plus alias of the same authorized mailbox. No manual send endpoint was used for the automatic-creation assertion. The checkpoint and raw invitations remain private, and repeated verification never automatically resends a recorded attempt. Provider acceptance is not independent confirmation of inbox delivery.
- All 20 normal HTTPS login, cookie, CSRF and two-client live-state assertions passed after deployment. These checks did not change existing passwords. [HTTPS evidence](evidence/https-smoke.json).

See [deployment status](DEPLOYMENT-STATUS.md) for tunnel restart instructions and unresolved release findings.
