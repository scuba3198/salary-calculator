<div align="center">

# Nepali salary calculator

[![Deploy to GitHub Pages](https://github.com/scuba3198/salary-calculator/actions/workflows/deploy.yml/badge.svg)](https://github.com/scuba3198/salary-calculator/actions/workflows/deploy.yml)
[![Live demo](https://img.shields.io/badge/Live-Demo-6366f1)](https://scuba3198.github.io/salary-calculator)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 7](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20DB-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)

<img src="./public/assets/screenshot-dark.png" alt="The calculator in dark mode, with a Bikram Sambat month and the monthly salary" width="800" />

**[Open the live app](https://scuba3198.github.io/salary-calculator)**

</div>

Mark the days you worked on a Bikram Sambat calendar, and the app shows your gross salary, TDS, and net salary for the month. You can keep a separate workspace for each job, each with its own hourly rate, daily hours, and TDS percentage.

| Light mode | Dark mode |
| :---: | :---: |
| <img src="./public/assets/screenshot-light.png" alt="The calculator in light mode" width="400" /> | <img src="./public/assets/screenshot-dark.png" alt="The calculator in dark mode" width="400" /> |

## What it does

- **Calendar.** The month grid uses Bikram Sambat dates and marks Saturdays as holidays. Tap a day to mark it as worked. Tap it again to clear it.
- **Salary.** Each marked day counts as the workspace's daily hours. Gross salary is total hours times the hourly rate. TDS is one flat percentage of the gross.
- **Workspaces.** Add, rename, switch, and delete workspaces. The app remembers the last workspace you used.
- **Reset month.** **Reset Month** clears every day marked in the month on screen, after you confirm.
- **Guest mode.** You can use the app without an account. The guest workspace name, rate, daily hours, and TDS are kept in this browser's `localStorage`. Marked days are not saved for guests. Logging in shows your account's workspaces, and guest data is not copied into the account.
- **Install.** The app is a PWA. On a phone browser that supports installing, a banner offers **Install App**.

## How it works

React components send intents, such as `ToggleDate`, to a queue. An Effect program reads the queue, calls the services, and updates one `SubscriptionRef` that holds the app state. React reads that state through `useSyncExternalStore` in `src/hooks/useAppRuntime.ts`.

```mermaid
graph TD
    UI["React components"] -- "dispatch(intent)" --> Queue["Intent queue"]
    Queue --> Handlers["Intent handlers in src/runtime/AppRuntime.ts"]
    Handlers --> Services["Services: Supabase, Auth, Org, Attendance, LocalStorage"]
    Services --> State["SubscriptionRef with the app state"]
    State -- "state stream" --> UI
```

| Technology | Use |
| :--- | :--- |
| Effect | App state, the intent queue, and calls to Supabase |
| React 19 | The UI |
| TypeScript | Types, checked with `@tsconfig/strictest` |
| Supabase | Accounts and the Postgres database |
| CSS | Styles in `src/index.css` |
| vite-plugin-pwa | The web app manifest and a service worker that caches the app files |

## Run it locally

1. Clone the repo and install the dependencies.

	```bash
	git clone https://github.com/scuba3198/salary-calculator.git
	cd salary-calculator
	npm ci
	```

2. For a new database, follow [Database setup](supabase/README.md) to create the tables, triggers, grants, and RLS policies.

3. Create `.env.local` in the repo root with your Supabase project URL and anon key.

	```bash
	VITE_SUPABASE_URL=...
	VITE_SUPABASE_ANON_KEY=...
	```

4. Start the dev server.

	```bash
	npm run dev
	```

## Tests and checks

Run the same checks as CI before you push.

```bash
npx biome ci src/
npm run forbidden:check
npm run typecheck
npm test
```

- `npx biome ci src/` checks lint and formatting. `npm run check` fixes what Biome can fix.
- `npm run forbidden:check` runs `scripts/forbidden-patterns.mjs`. It fails if app code outside tests calls `Effect.runSync`, `Effect.runPromise`, `Effect.catchAll`, `Effect.mapError`, `console.log`, or `console.error`.
- `npm test` runs Vitest. The tests cover the salary math and boot the whole app against a fake Supabase server to test what a user does.
- `npx playwright test` runs the end-to-end tests on Chromium against a production build. They cover the guest journey, the login dialog, the install banner, and the PWA manifest.

`.github/workflows/ci.yml` runs Biome, the forbidden-pattern check, the typecheck, the tests, and the build on every pull request and every push to `master`. Then it runs the Playwright tests. `.github/workflows/deploy.yml` deploys `master` to GitHub Pages.

<div align="center">
  <sub>Built by <a href="https://github.com/scuba3198">Mumukshu D.C</a></sub>
  <br />
  <sub>&copy; 2026 Salary Calculator. All rights reserved.</sub>
</div>
