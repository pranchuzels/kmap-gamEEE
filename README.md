# K-Map GamEEE

Practice minimizing Boolean functions on two- to six-variable Karnaugh maps. The React frontend uses Vite. Django handles generation, grading, daily challenges and Time Attack.

## Run locally on Windows

Use PowerShell, Node.js 22.12+ and uv. Both terminals start in the repository root. The backend commands use a separate ignored SQLite database. Leave `DATABASE_URL` and `POSTGRES_URL` unset for local development, since either one takes precedence over SQLite.

### Terminal 1 · Django

```powershell
Set-Location backend
uv venv --python 3.12 env
uv pip install --python .\env\Scripts\python.exe -r requirements.txt
$env:KMAP_SQLITE_PATH = 'local.sqlite3'
.\env\Scripts\python.exe manage.py migrate
.\env\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

### Terminal 2 · Vite

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open [the game](http://localhost:5183/kmapgameee/). Vite forwards `/kmapgameee/api` to Django on port 8000. Clear any old `VITE_API_BASE_URL` override in the frontend terminal or Vite environment files to use the proxy.

On later runs, skip the uv and npm installation steps. Set `KMAP_SQLITE_PATH` in each new backend terminal. Run migrations again after pulling database changes. Ctrl+C stops each server.

## Run the checks

In the backend terminal, with the same local database settings, run

```powershell
.\env\Scripts\python.exe manage.py check
.\env\Scripts\python.exe manage.py makemigrations --check --dry-run
.\env\Scripts\python.exe manage.py test kmap
```

In the frontend terminal, run

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

The independent small-map tests cover all 13,284 combinations of two- and three-variable maps and requested forms. Other tests cover larger maps, wrapping groups, alternate optima, lesson progression, answer feedback, timers, retries and leaderboard scoring.

## Learn and practice

- **Guided lessons** contains eight exercises, from finding a pair to combining groups across layers. Open a hint or inspect a worked example without losing your attempt. Check your own groups to complete a lesson. Equally minimal answers count. **Next lesson** always advances one exercise, even on a replay. **Finish lessons** appears after the eighth exercise.
- **Draw groups** by dragging a rectangle or selecting individual cells, then choose **Add group**. Tap opposite edges or corners to wrap a group. On a keyboard, Tab moves between layers, arrow keys move within a layer and Space or Enter toggles the focused cell. Groups may overlap. Each group must contain at least one required cell and every combination of the variables that change.
- **Inspect a group** by hovering over it or its term. Both light up and the explanation shows which variables stay fixed. Click the colored outline or term to pin it. Preview another group and move away to return to the pin. Click the pinned term again to clear it. On editable maps, tap the values to select cells or change them. Choose **Edit group** on a pinned group to adjust it, then save or cancel. In SOP, group the 1s and complement variables fixed at 0. In POS, group the 0s and complement variables fixed at 1.
- **Practice** also accepts typed answers. Syntax and form errors preserve your streak. A graded mistake resets it. Missing cells carry a plus sign and extra cells a minus sign. An equivalent answer that can be shortened gets a suggestion and a comparison of its group and literal counts. Hover over a term in a graded typed answer to preview its dashed group. Click to pin it, then choose **Show solution** to compare it with the solid groups. You can pin a solution term independently. **Try again** clears the pins and lets you edit the same answer.
- **Sandbox** lets you cycle cells through 0, 1 and X, switch between SOP and POS, and compare your own grouping with the solver. Editing a cell or changing form clears your groups. Changing the variable count starts a blank map.
- **Light** and **Dark** switch the entire interface. On first use the game follows the device theme. The browser saves theme preference and completed lessons locally when storage is available.

Practice starts without a username. Daily and Time Attack require a leaderboard name and use typed answers. Practice hints and group drawing are disabled during ranked play.

## Game rules

- The solver minimizes the number of groups first and the total number of literals second. It accepts any equally minimal cover, even if the answer list displays only a sample of up to 16. A submitted expression must agree with every fixed cell. X cells can take either value.
- Enter SOP as `AB + A'B'` and POS as `(A+B)(A'+B')`. Letter case, spacing, order and straight or typographic prime marks are interchangeable.
- Practice keeps its don't-care setting across questions. Progressive switches to Medium after five consecutive correct answers and Hard after ten. A wrong answer resets the streak.
- The daily puzzle changes at midnight UTC. The first start fixes the clock for that name and date. Resume an unfinished puzzle in the same browser with the same name. An open puzzle submitted after midnight still scores against its original day. The first correct answer fixes the time, with a one-second minimum.
- Time Attack lasts 60, 180 or 300 seconds. Django checks the deadline when it handles the answer. A wrong answer invalidates the run. Only valid runs with at least one correct answer enter the leaderboard. After a mistake or timeout, the results screen shows the last map and one minimum solution. After a wrong answer, it also shows your submitted expression and the same feedback as Practice. Hover over a term in your answer to see its dashed outline alongside the solid solution groups. Click to pin a term from each expression independently. Click again to unpin. If the tab reloads, use the resume button to reconnect or retrieve the result. Ranking happens on the first check or finish request after expiry. Closing the tab before that request can leave a run unranked.
- Matching scores share a rank. Display names are not authenticated accounts. Recovery depends on access to the browser's local storage for Daily and tab session storage for Time Attack.

## Deployment and API changes

The existing Compose setup supports in-place submodule updates. Once the server loads the new code, Django's `runserver` applies pending migrations before serving requests. The parent repository or its deployment automation controls when the submodule updates.

**Campus submodule compatibility.** The parent deployment checks out `ea6bd9ad` before switching to the release. That revision tracks 12 Python 3.12 cache files that the running backend may rewrite. This branch keeps those exact Git entries so checkout can carry local changes forward. Django redirects bytecode reads and disables writes. Do not regenerate or delete those entries while the parent still uses the old checkout. Once the parent has retired that step and cleared local cache changes, the compatibility files can be removed.

On first startup with default SQLite settings, the app takes a verified snapshot of the server's actual `backend/db.sqlite3`. It keeps the original unchanged, saves a backup at `backend/.kmap-data/before-upgrade.sqlite3`, and runs the game on `backend/.kmap-data/db.sqlite3`. Future starts reuse that working copy. Both new files are ignored by Git. Keep the original tracked file unchanged for servers that have yet to upgrade.

Compose creates the `kmap-leaderboards` volume at `/app/server/.kmap-data` when it creates or recreates the backend. This keeps new scores outside the submodule cleanup. A new volume starts from the bundled snapshot. Before that configuration takes effect, an existing container that only reloads code still uses the host directory, which a cleanup at `ea6bd9ad` can remove. Deleting the volume or changing Compose projects can also reset scores. Explicit `KMAP_SQLITE_PATH`, `DATABASE_URL` and `POSTGRES_URL` settings continue to select their own database without importing the original.

Migration `0006_ranked_sessions` adds two tables and retains the existing leaderboards. Set the same private `SECRET_KEY` on all backend workers. With no configured key, Django uses a temporary key and restarting the process invalidates active practice tokens.

The Compose file targets an existing Traefik installation with an external `proxy` network. It uses the campus path and internal service ports. The local instructions above work without Docker. `KMAP_API_TARGET` changes the development proxy destination. `VITE_API_BASE_URL` overrides browser routing, including the separate Vercel backend.

- `POST /user` starts practice or a daily attempt. For anonymous practice, send a difficulty such as `{ "difficulty": "medium", "allow_dont_cares": true }`. Submit `{ "type": 0, "user": { "practice_token": "...", "answer": "A" } }` to `POST /game`. A graded practice answer includes `next_user`. The former client-controlled `type: 1` advance was removed.
- Practice feedback includes a `kind` of `syntax`, `wrong_form`, `wrong_values`, `nonminimal` or `correct`. Cell numbers in `missing` and `extra` refer to the labels on the map, independent of display order. On a graded mistake, replace `practice_token` with the returned `retry_token` to replay the same board with a reset streak. Practice is stateless and unranked. The ranked endpoints do not accept practice tokens.
- Daily submissions use `session_id` instead of `practice_token`. The start request can include a private UUID `start_id` to retry a lost response or a `session_id` to resume. `POST /finish-timed` reads the completed result by session ID. The public daily endpoints return standings and status without exposing the puzzle or solution.
- `POST /start-time-attack` returns a private `session_id`, a `question_id` and a deadline. Send both IDs and the answer to `POST /check-time-attack`. `POST /finish-time-attack` takes only the session ID. Before the deadline it returns the current question. Only finished runs return `last_map` with the final question, minimum `expression` and matching `q_groupings`. When an incorrect answer ends the run, `last_map` also includes `submitted_answer` and `feedback`. Repeated check and finish requests cannot credit the same question or run twice.
