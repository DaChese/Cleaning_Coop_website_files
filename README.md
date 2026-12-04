# Go Pro Cleaning Cooperative

A bilingual HTML/CSS/JavaScript website, with one small Node.js server for direct quote requests. Railway can deploy this repository from GitHub. No TypeScript, frontend framework, database, package dependencies, or build step.

## Run locally

Use Node.js 24. From the repository root:

```sh
npm start
```

Open http://localhost:3000. Without email credentials, pages work and quote submission shows an honest “not ready” message. To configure local sending, copy `.env.example` to `.env` and fill in its values. Never commit `.env`.

On Windows PowerShell, if `npm.ps1` is blocked, use `npm.cmd start`, `npm.cmd test`, and `npm.cmd run check`.

## Deploy from GitHub to Railway

1. Put the contents of this folder at your GitHub repository root. Keep `Dockerfile`, `server.js`, `package.json`, `tests/`, and `Draft/concepts/` in their existing relative locations. Do not upload draft archives or private notes. The prepared deployment ZIP contains only the intended files.
2. In Railway, create a service from that GitHub repository and select the branch to deploy (normally `main`). If the project lives inside another repository folder, set Railway's root directory to that folder instead.
3. Railway detects the `Dockerfile`. It runs `node server.js`, binds to `0.0.0.0`, and uses Railway's injected `PORT`. There is no custom build command or package installation.
4. Generate a public domain in the service's Networking settings. Set **Healthcheck Path** to `/health` in the service's deployment settings. Use one replica for this starter.
5. Add the variables below to Railway. Set `PUBLIC_ORIGIN` to the exact generated origin, e.g. `https://your-service.up.railway.app`, with no trailing slash/path. Updating the site to an additional custom domain requires updating this variable. The app also accepts the HTTPS origin from Railway’s `RAILWAY_PUBLIC_DOMAIN` automatically.
6. Redeploy. Confirm `/health` returns `{"status":"ok"}`, load the homepage, and test one English and one Spanish quote. Check the provider's delivery status and receiving inbox/spam folder. Success from the website means the provider accepted the message, not proof of inbox delivery.
7. Keep GitHub autodeploys enabled for the intended branch. Optionally enable **Wait for CI** after the included GitHub Actions workflow has run successfully. Review permissions before granting Railway access to additional repositories.

Railway references: [GitHub autodeploys](https://docs.railway.com/deployments/github-autodeploys), [health checks and PORT](https://docs.railway.com/deployments/healthchecks). This project uses a Dockerfile and dashboard settings, without relying on a legacy `railway.json` file.

## Email setup (Resend)

| Railway variable | Purpose |
| --- | --- |
| `PUBLIC_ORIGIN` | Exact HTTPS origin where visitors use the form. Use for your canonical/custom domain. The Railway-provided public domain is accepted automatically. |
| `RESEND_API_KEY` | Sending API key. Keep it in Railway Variables, never frontend JavaScript or GitHub. |
| `EMAIL_FROM` | Sender at your verified domain, e.g. `Go Pro Quotes <quotes@your-domain.com>`. |
| `QUOTE_TO` | Receiving address; defaults to `goprocleaningcoop@gmail.com`. |
| `QUOTE_MAX_PER_HOUR` | Global per-process sending-attempt budget; default `20`. |

Create a Resend account, verify a domain you own using its supplied DNS records, and create a sending key. **A Gmail inbox can receive these requests, but you cannot use `gmail.com` as your verified sender domain.** If you do not own a domain yet, live unrestricted sending needs that setup or a different configured email provider. No provider account or DNS record has been created for you.

The server fixes the recipient, validates input, and sets the visitor's email as `reply_to`. Reply to the notification to contact the visitor. Do not set the visitor's address as the sender. The server uses [Resend's Send Email API](https://resend.com/docs/api-reference/emails/send-email); see [verified domains](https://resend.com/docs/dashboard/domains/introduction).

## Checks

```sh
npm run check
npm test
```

Tests run real HTTP requests against a local server with a mocked mail provider. Aldo's English and Spanish inputs are included. Tests cover the frontend submission states, validation, origin restrictions, duplicate retries, provider failures, public-file allowlist, and basic abuse controls. **No real email is sent by tests.** Browser rendering, native browser behavior, Docker execution, provider credentials, DNS, and inbox delivery need verification in their actual environments.

## Editing and data flow

- `Draft/concepts/index.html`: bilingual content, phone, email, services, legal links.
- `Draft/concepts/styles.css`: responsive styling and flyer colors.
- `Draft/concepts/app.js`: safe translation formatting and direct form submission.
- `server.js`: static allowlist, security headers, `/health`, and `/api/quotes`.
- `tests/`: current automated tests. Historical draft tests are not the deployment tests.
- `.github/workflows/check.yml`: checks on pull requests and pushes to `main`.

Only the whitelisted public files are served. The Docker image excludes archives, reference flyers, test reports, notes, and credentials. The form sends name, email, selected service, message, and language to the server and then to Resend for delivery to the co-op inbox. This app stores no submissions in a database and does not log their contents. The provider and receiving mailbox have their own data handling/retention.

Origin checks, a honeypot, body limits, timeouts, duplicate-request handling, and a global request/email budget provide basic abuse controls. They are not a substitute for bot protection at higher traffic. The in-memory budgets/deduplication reset on restart and are not shared between replicas. Keep one replica; add durable rate limiting or CAPTCHA before scaling. Logs should never contain form content or provider credentials.

The Terms and Privacy pages are still clearly marked placeholders. Finalize them for this actual server/provider data flow before a public launch. Confirm service details, contact information, and image permission. The stock photo still loads from Unsplash with a local CSS fallback.

## Status

Prepared locally for GitHub and Railway. Nothing has been pushed, deployed, or sent through a real email provider. A repository destination, Railway connection, verified sender domain, and email credentials are still needed.

## Safe first commit

The root `.gitignore` uses an explicit allowlist. Only the 17 approved source, deployment, documentation, workflow, and test files can be picked up by `git add .`. All other files stay ignored, including real `.env` files, draft archives, the full flyer reference, and historical test reports. When intentionally adding a new project file, add its exact path to `.gitignore` too. Do not use `git add -f` to bypass the list. `.env.example` is safe because its provider credentials are blank. The public phone number and receiving email remain visible in website source.

## Quote form returns 403 / origin

A live diagnostic reproduced `403 {"error":"origin"}` when posting from `https://cleaningcoopwebsitefiles-production.up.railway.app`. This means the request is blocked before the email provider is contacted. The code now accepts Railway's trusted `RAILWAY_PUBLIC_DOMAIN` hostname automatically, alongside any explicit `PUBLIC_ORIGIN`; unrelated origins remain blocked. Railway documents that variable at https://docs.railway.com/variables/reference.

To fix an existing deployment immediately, set `PUBLIC_ORIGIN=https://cleaningcoopwebsitefiles-production.up.railway.app` in Railway Variables and deploy the variable change. Do not include `/?lang=en`, any other path, or `localhost`. Alternatively deploy the updated code so the generated Railway domain is recognized automatically. Keep `RESEND_API_KEY` and `EMAIL_FROM` configured too; the origin error currently prevents determining whether email delivery is ready. Live diagnostic request ID: `4a619dee-c147-4a52-9f98-73e5175ec25d`; no message was sent because the origin check rejected it.
