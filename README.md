# PRMentor

Personal open-source pull request tracker built with Next.js (App Router, TypeScript) and Tailwind CSS. Fetches **live PR data** strictly for your selected GitHub repositories—no hardcoded mock data.

## Features

- **Live GitHub Sync (GraphQL + Public REST Fallback):** Uses GitHub GraphQL when `GITHUB_TOKEN` is configured (`OPEN`, `MERGED`, `CLOSED`, draft status, review decisions, CI check status, diff stats), and falls back to GitHub public search REST API when no token is set.
- **Selected-Repo Filtering:** Batches `is:pr author:<username> repo:...` queries under GitHub's 256-character search query limit so you only pull PRs from the repositories you track.
- **Read-Only Showcase Mode on Deploy:** In production (`NODE_ENV=production` or `PRMENTOR_READ_ONLY=true`), delete/add buttons, Settings, note editing, and mutating API routes are disabled so public visitors can browse and filter your live PRs safely.

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure [.env.local](.env.local) with your `GITHUB_TOKEN` and `GITHUB_USERNAME`.
3. Start the dev server:
   ```bash
   npm run dev
   ```

## Deploying (e.g. Vercel) & Adding Future Repos

1. Set these environment variables in your hosting dashboard:
   - `GITHUB_TOKEN` — Fine-grained PAT with **Public Repositories (read-only)**
   - `GITHUB_USERNAME` — Your GitHub handle (e.g. `padmasri-web`)
   - `GITHUB_REPOS` *(optional)* — Comma-separated list of tracked repos, e.g. `jaegertracing/jaeger,jaegertracing/jaeger-ui,open-telemetry/opentelemetry-js` (if omitted, falls back to [config/repos.json](config/repos.json))
2. **To add new repos in the future:** Either append `,owner/new-repo` to `GITHUB_REPOS` in your hosting dashboard and redeploy, or add it to [config/repos.json](config/repos.json) and `git push`.
