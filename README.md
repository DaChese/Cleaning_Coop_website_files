# Go Pro Cleaning Cooperative

Bilingual HTML, CSS and JavaScript, served by a small Node.js 24 server on Railway. No TypeScript, packages, database or build step.

## Run and check

Run `npm start` from this folder and open http://localhost:3000. Use `npm run check` and `npm test` for automated checks. In PowerShell, use `npm.cmd` if scripts are blocked.

## Quote email setup

The quote form now uses Web3Forms, with the supplied co-op form key configured by default. The key is a public form identifier intended for browser use, not a Gmail password. Its receiving inbox is managed in Web3Forms. The visitor email becomes Reply-To, so you can reply from Gmail.

The browser reads `/api/form-config`, then submits directly to `https://api.web3forms.com/submit`. Web3Forms requires browser submissions on its free plan; server-side usage requires a paid plan and IP whitelisting. See the [official API reference](https://docs.web3forms.com/getting-started/api-reference).

To override the form key, set `WEB3FORMS_ACCESS_KEY` in the Railway **service's** Variables. Shared variables must also be referenced by that service. Do not enter Gmail passwords. For a different website, use that website's own form key and receiving inbox.

Resend, SMTP, a verified sender domain, and `PUBLIC_ORIGIN` are no longer needed for this form. You can remove old `RESEND_API_KEY`, `EMAIL_FROM`, `QUOTE_TO`, and `QUOTE_MAX_PER_HOUR` settings.

## GitHub and Railway

Keep this folder as the repository root. Railway uses the included Dockerfile, runs `node server.js`, and supplies `PORT`. Generate a public domain and set the healthcheck path to `/health`. Push your changes to the branch Railway watches and wait for deployment.

After deployment, submit one clearly labeled English test and one Spanish test from the website. Check Gmail inbox and spam. A website success means provider acceptance, not confirmed inbox arrival. Automated tests use mocks and send no email.

## Editing and security

- `Draft/concepts/index.html`: bilingual content and contact details.
- `Draft/concepts/styles.css`: responsive styling and flyer colors.
- `Draft/concepts/app.js`: language switching and Web3Forms submission.
- `server.js`: public-file allowlist, security headers, health and public form configuration.
- `tests/`: local HTTP and frontend tests, including English/Spanish success, failures and repeat clicks.

The server does not receive or store quote content. Name, email, service, message and language go to Web3Forms and the configured inbox. Honeypot checks and provider filtering help reduce spam; browser validation and repeat-click protection are convenience measures, not server-enforced security. There is no durable duplicate prevention or automatic retry. A timeout can leave delivery uncertain.

CSP allows connections only to this site and Web3Forms. Visitor text is never inserted with innerHTML. Only approved public files are served; .env, notes and archives are excluded. The provider and Gmail have their own data retention policies. Terms and Privacy remain placeholders and need final wording for this data flow before public launch.

The root .gitignore allows only the 17 intended source, deployment, documentation and test files. Real .env files remain ignored. Add new intended paths to the allowlist; do not bypass it with git add -f.
