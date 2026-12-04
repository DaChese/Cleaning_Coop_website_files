# Go Pro Cleaning Cooperative

Bilingual HTML, CSS and JavaScript, served by a small Node.js 24 server on Railway. No TypeScript, packages, database or build step.

## Run and check

Run `npm start` from this folder and open http://localhost:3000. Use `npm run check` and `npm test` for automated checks. In PowerShell, use `npm.cmd` if scripts are blocked.

## Quote email setup

The quote form uses Formspree at `https://formspree.io/f/xyejgagb`. This is a public endpoint, not a password. The receiving Gmail address and notification settings are managed in Formspree. Verify the recipient email there. Visitors' email addresses become Reply-To.

The browser submits directly using vanilla JavaScript fetch, with JSON and `Accept: application/json`. No SDK, React, SMTP, Gmail authorization or custom sender domain is needed. See the [AJAX guide](https://help.formspree.io/articles/building-your-form/submit-forms-with-javascript-ajax/).

The form action in index.html is the single endpoint setting. No `/api/form-config` or email-provider environment variable is used. Remove obsolete `WEB3FORMS_ACCESS_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `QUOTE_TO`, and `QUOTE_MAX_PER_HOUR` settings from Railway when convenient. PUBLIC_ORIGIN is no longer required.

If using Formspree's Restrict to Domain setting, enter `cleaningcoopwebsitefiles-production.up.railway.app` without a protocol. The page and server use strict-origin-when-cross-origin so Formspree can identify the origin without receiving URL paths or query strings. The stock image still uses no-referrer separately.

Free-plan allowance is 50 submissions per account per month. Confirm current limits in Formspree. Configure provider spam protection in its dashboard; the local honeypot is only an extra filter, not server-enforced bot protection.

## GitHub and Railway

Keep this folder as the repository root. Railway uses the included Dockerfile, runs `node server.js`, and supplies `PORT`. Generate a public domain and set the healthcheck path to `/health`. Push your changes to the branch Railway watches and wait for deployment.

After deployment, submit one clearly labeled English test and one Spanish test from the website. Check Gmail inbox and spam. A website success means provider acceptance, not confirmed inbox arrival. Automated tests use mocks and send no email.

## Editing and security

- `Draft/concepts/index.html`: bilingual content and contact details.
- `Draft/concepts/styles.css`: responsive styling and flyer colors.
- `Draft/concepts/app.js`: language switching and Formspree submission.
- `server.js`: public-file allowlist, security headers, health checks.
- `tests/`: local HTTP and frontend tests, including English/Spanish success, failures and repeat clicks.

The server does not receive or store quote content. Name, email, service, message and language go to Formspree and the configured inbox. A local honeypot and provider filtering help reduce spam; browser validation and repeat-click protection are convenience measures, not server-enforced security. There is no durable duplicate prevention or automatic retry. A timeout can leave delivery uncertain.

CSP allows connections only to this site and Formspree. Visitor text is never inserted with innerHTML. Only approved public files are served; .env, notes and archives are excluded. The provider and Gmail have their own data retention policies. Terms and Privacy remain placeholders and need final wording for this data flow before public launch.

The root .gitignore allows only the 17 intended source, deployment, documentation and test files. Real .env files remain ignored. Add new intended paths to the allowlist; do not bypass it with git add -f.
