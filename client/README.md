# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default tseslint.config({
  extends: [
    // Remove ...tseslint.configs.recommended and replace with this
    ...tseslint.configs.recommendedTypeChecked,
    // Alternatively, use this for stricter rules
    ...tseslint.configs.strictTypeChecked,
    // Optionally, add this for stylistic rules
    ...tseslint.configs.stylisticTypeChecked,
  ],
  languageOptions: {
    // other options...
    parserOptions: {
      project: ["./tsconfig.node.json", "./tsconfig.app.json"],
      tsconfigRootDir: import.meta.dirname,
    },
  },
});
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from "eslint-plugin-react-x";
import reactDom from "eslint-plugin-react-dom";

export default tseslint.config({
  plugins: {
    // Add the react-x and react-dom plugins
    "react-x": reactX,
    "react-dom": reactDom,
  },
  rules: {
    // other rules...
    // Enable its recommended typescript rules
    ...reactX.configs["recommended-typescript"].rules,
    ...reactDom.configs.recommended.rules,
  },
});
```

## End-to-end tests

Install client dependencies with `npm ci` from this directory. This includes
Vitest for `npm run test:unit` and build-time checking of test files; CI installs
the client independently and does not use the repository root's dependencies.

This project includes a small Playwright E2E test that verifies the PKCE tokens are stored in sessionStorage before the OAuth redirect.

Install Playwright and browsers locally:

```powershell
cd client
npm i -D @playwright/test
npx playwright install
```

Run tests:

```powershell
npm run e2e
```

To run one configured browser, use `npm run e2e -- --project=chromium` (or
`firefox` / `webkit`). The script selects `e2e/playwright.config.ts`; invoking
Playwright without this config does not select the application's E2E suite.
The browser and Firebase deployment workflows use Ubuntu 24.04 because the
locked Playwright release does not support Ubuntu 26.04.

The same suite runs against Firebase when `PLAYWRIGHT_BASE_URL` is set. Tests
must use the built UI (not browser imports from `/src`) and keep mocked OAuth
redirects on the tested site's origin. Drag helpers must scroll source and
target elements into the viewport on phone layouts. Check the source's
`aria-pressed` state for drag activation; drop-animation overlays can overlap
between consecutive drags.

### Saved cooking state

Automatic session expiry removes authentication but preserves per-user saved
state. Signing back into the same account restores ingredient checkmarks,
serving scale, cooking step and timers; running timers keep their original
deadline. Another account does not load that saved state. Existing retention
limits still apply: 12 hours for cooking progress and 24 hours for timers.
Deliberately choosing **Sign out** still clears all app-owned saved user data.

### API origin and refresh cookies

Production builds use the page's origin for every API/auth request, regardless
of `VITE_API_URL`. Firebase Hosting rewrites those requests to Cloud Run while
leaving `/auth/callback` on the SPA. This also works on custom Hosting domains.
The backend uses the HttpOnly `__session` cookie required by Hosting's cookie
forwarding; the legacy `refreshToken` cookie remains supported for older clients.
Deploy backend support first, then Hosting, and sign in once on the Hosting site.

Development can still set `VITE_API_URL`; without it, calls use the Vite proxy.
Playwright's local server sets it to the tested origin for first-party cookies.

### Image recipe imports

The API runs native Tesseract with English language data, then parses the
recognized text into recipe fields for review. Each uploaded image must
contain readable text; if one fails, the import reports the failing image
instead of saving a partial recipe. Text editor failures leave the text in
place for correction or explicit raw import.

### Development bypass for authentication (optional)

If you are seeing PKCE/sessionStorage persistence issues in development, you can enable a safe development-only bypass that simulates a logged-in user without going through Google OAuth.

1. Set a local env var in `client/.env.development` or your shell:

   ```powershell
   # enable the dev bypass (ONLY for local development)
   $env:VITE_DEV_BYPASS = 'true'
   ```

   Or add to `client/.env.development`:

   ```dotenv
   VITE_DEV_BYPASS=true
   ```

2. Start the dev server and open: `http://127.0.0.1:5173/dev-login`

3. Click the **Simulate Sign In (Dev)** button to populate a fake user and token in `localStorage` and navigate to `/profile`.

Important: This bypass is strictly for local development. Do NOT enable `VITE_DEV_BYPASS` in production or CI. Remove the env var before deploying.

### Ensure refresh tokens work in development (cookies & CORS)

When running development servers for the `client` and `server` on different ports (for example `http://<DB_HOST>:5173` and `http://<DB_HOST>:8000`) browsers may block cross-site cookies used for refresh rotation. To avoid this issue, either:

- Run the `client` dev server with a proxy that forwards API calls to the `server` so they appear same-origin (recommended), or
- Use HTTPS + SameSite=None set on cookies (more complex), or
- Use `VITE_DEV_BYPASS` to skip the full auth flow for development only.

To enable the Vite dev proxy (recommended), the repository already sets a proxy in `client/vite.config.ts`. Confirm you started the server first, then run:

```powershell
# Start server (dev)
cd server
npm run newDev

# In a separate shell, start the client dev server which will proxy /auth and /api to the server
cd client
npm ci
npm run dev
```

When using the proxy, the `refreshToken` cookie is set under the same origin and will be sent by the browser on `POST /auth/refresh` requests. If you still see refresh failures, check the server debug route:

```powershell
# Verify the server sees the cookie
curl -i -X GET --cookie "refreshToken=<cookieValue>" http://<DB_HOST>:8000/auth/debug/cookies
```

Or visit the client, open devtools, reproduce the login flow, and examine the network request to `/auth/refresh` and the `Cookie` header presence.

If you use `http://127.0.0.1:5173` instead of `http://<DB_HOST>:5173`, ensure the server CORS config allows that origin (we already permit `http://127.0.0.1:5173` by default).

The E2E tests start the Vite dev server automatically and run against `http://127.0.0.1:5173`.

Run Safari-like tests using WebKit:

```powershell
npx playwright install webkit
npm run e2e:webkit
```

Note: Playwright's WebKit project runs the Safari engine (WebKit) — this is the supported way to test Safari behavior cross-platform. It emulates Desktop Safari via the `devices['Desktop Safari']` preset. If you need to validate the actual Safari application on macOS use Apple's safaridriver instead.

Run Firefox tests:

```powershell
npx playwright install firefox
npm run e2e:firefox
```

## Deploying to Firebase

These repository files include a GitHub Actions workflow and a Firebase hosting configuration to build and deploy the `client` site on pushes to the `main` branch:

- `client/firebase.json` — Hosting configuration (publishes `dist/` and rewrites to `index.html`).
- `.github/workflows/firebase-deploy-client.yml` — CI workflow that builds `client` and deploys with `firebase-tools`.

### Required secrets

The GitHub Actions workflow expects two repository secrets to be configured in your repository settings:

- `FIREBASE_PROJECT` — your Firebase project ID (for example `my-app-12345`).
- `FIREBASE_TOKEN` — a CI token generated from your Firebase account used by `firebase-tools`.

To generate a `FIREBASE_TOKEN` locally run (PowerShell):

```powershell
# from the repository root
cd client
# If you don't have the Firebase CLI installed, use npx to run it without global install
npx firebase login:ci

# The command prints a token you can copy and save as the FIREBASE_TOKEN secret
```

Add the secrets to GitHub:

1. In your repo, go to `Settings` → `Secrets and variables` → `Actions` → `New repository secret`.
2. Create `FIREBASE_PROJECT` and `FIREBASE_TOKEN` with the values above.

Alternatively, you can set repository secrets from the command line with the GitHub CLI:

```powershell
# Example using gh; you will be prompted for values
gh secret set FIREBASE_PROJECT --body "my-firebase-project-id"
gh secret set FIREBASE_TOKEN --body "<your-token-here>"
```

### Deploying locally (manual)

To build and deploy from your machine using the same steps the CI uses:

```powershell
cd client
npm ci
npm run build
# Install firebase-tools if you don't have it globally, or use npx to run it
npx firebase-tools deploy --project "<your-firebase-project-id>" --only hosting
```

Replace `<your-firebase-project-id>` with the value of your Firebase project.

### CI (GitHub Actions)

The workflow `.github/workflows/firebase-deploy-client.yml` triggers on pushes to `main`. Once `FIREBASE_PROJECT` and `FIREBASE_TOKEN` are set in the repository secrets, pushes to `main` will build and deploy the `client` automatically.

This workflow also runs the Playwright E2E suite against the deployed site after a successful deploy. The workflow sets `PLAYWRIGHT_BASE_URL` to the default Firebase hosting domain `https://${{ secrets.FIREBASE_PROJECT }}.web.app` so tests target the live site.

### Backend / API URL (important)

Your client build must know the correct backend API URL at build time. In local development the client defaults to `http://<DB_HOST>:8000` (see `client/.env`). When you deploy the static site, the built files will contain whatever `VITE_API_URL` value was present at build time — if that value points to `http://<DB_HOST>:8000`, the hosted site will try to contact your local machine and the browser will fail with `ERR_CONNECTION_REFUSED`.

To avoid the `Failed to fetch` / `ERR_CONNECTION_REFUSED` error in production, provide the production API URL when building. Two options:

- Add a repository secret `VITE_API_URL` (recommended for CI). The deployment workflow uses that secret when building so the deployed site points to the correct API.
- Or create a `client/.env.production` file with `VITE_API_URL=https://api.example.com` before running `npm run build` locally.

Set the `VITE_API_URL` repository secret in GitHub (Settings → Secrets → Actions). The workflow will use that value to build the site.

Example local build (PowerShell) that sets the env for a one-off build:

```powershell
# Replace with your API endpoint
$env:VITE_API_URL = 'https://api.my-backend.example'
cd client
npm ci
npm run build
npx firebase-tools deploy --project "<your-firebase-project-id>" --only hosting
```

If you prefer the CI to use a service-account JSON instead of `VITE_API_URL` as a secret, I can update the workflow to accept and use that instead — tell me which method you prefer.

### Running E2E tests against the hosted site

By default the Playwright E2E config starts a local Vite dev server. To run tests against the deployed Firebase URL you can:

1. Temporarily disable or remove the `webServer` setting in `client/e2e/playwright.config.ts` and set `baseURL` to `https://<your-firebase-hosting-domain>`.
2. Or run Playwright with the `--config` flag pointing to a custom config that sets the `baseURL` and no `webServer`.

Example quick test run against the live site (PowerShell):

```powershell
# set an environment variable for the deployed site and run playwright
$env:PLAYWRIGHT_BASE_URL = 'https://<your-firebase-hosting-domain>'
cd client
npx playwright test
```

Replace `<your-firebase-hosting-domain>` with the domain Firebase assigned to your site (or your custom domain).

If you want, I can also add a small `playwright.config.prod.ts` that points to the deployed URL and disables the `webServer` so CI can run E2E tests after deployment. Would you like me to add that?
