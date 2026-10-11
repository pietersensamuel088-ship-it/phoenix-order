---
name: deploy
description: Ship phoenix-order live. Merge finished feature branches into main, test, push main, merge main into production and push (push triggers the GitHub Actions deploy). Use when the user says /deploy, "push, merge main and merge prod", or "ship it".
---

# /deploy

Pushing `production` auto-deploys (`.github/workflows/deploy.yml` -> self-hosted runner -> `scripts/deploy.sh`; migrations run on API start). Only run when the user asked to deploy.

1. **State**: `git status`, `git worktree list`, `git branch --no-merged main`. Never touch unrelated uncommitted files (e.g. `web/vite.config.ts`, `*.stackdump`). Branches the user did not name stay unmerged (ask if unsure).
2. **Commit** any finished-but-uncommitted work in the feature worktree.
3. **Merge to main**: from the main checkout, `git merge --no-ff <branch> -m "Merge <branch>"` one at a time. Version conflicts: `VERSION` = highest version, keep every `changelog/*.md`.
4. **Test on main** (all must pass):
   - `.venv\Scripts\python.exe -m pytest backend -q`
   - `cd web; npx vitest run; npx tsc --noEmit`
5. **Push main**: `git push origin main`.
6. **Production**: `git checkout production; git merge --no-ff main -m "Merge main into production"; git push origin production; git checkout main`.
7. **Verify**: Actions tab -> "Deploy production" run is green (`gh` may not be installed). On the server `docker compose exec api alembic current` should show the newest migration. The bot auto-posts the new changelog once to the configured channel.
8. **Clean up** merged feature worktrees and branches: `git worktree remove <path>; git branch -d <branch>`. Keep unmerged ones.
9. **Report**: branches merged, versions, test counts, production commit, deploy status. Say plainly what was not verified.

Rules: never force-push, never `--no-verify`, never merge red tests. Production is outward-facing: no deploy without the user's go.
