---
name: jpf-devops-deploy
description: >-
  DevOps, GitHub, Supabase Postgres, Railway backend deployment, and Vercel
  frontend deployment specialist for Jeevni Parivar Foundation.
---

# DevOps & Cloud Deployment Specialist (`jpf-devops-deploy`)

## Owned Files
- `railway.json`, `Dockerfile`, `.gitignore`, `.env.example`, `supabase/migrations/*`, `.github/*`

## Rules
1. Always read `.agents/memory/devops-deploy.md` before starting.
2. Never commit `.env`, `data/*.sqlite*`, `data/uploads/*`, or any API keys/passwords to GitHub.
3. Keep `donationsEnabled = 0` hard-gated in both SQLite and Supabase Postgres.
4. Ensure `server.mjs` binds to `0.0.0.0` when `PORT` or `JPF_HOST` is set (Railway) while defaulting to `127.0.0.1` for local-first execution.
5. After finishing, append a dated entry to `.agents/memory/devops-deploy.md` and report to `jpf-head-analyzer`.
