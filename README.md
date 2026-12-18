# K-Map GamEEE

[Play K-Map GamEEE](https://digital.eee.upd.edu.ph/kmapgameee/) to practice Boolean minimization on two- to six-variable Karnaugh maps. Draw groups, write expressions, and compare your work with the solver.

## Game modes

| Practice mode | Goal |
| --- | --- |
| **Practice** | Draw groups to plan your solution, then enter a minimal expression. |
| **Reverse K-map** | Start with an expression and draw the group for each term. Available in Practice and Time Attack. |
| **Optimize it** | Fill a blank map from a nonminimal expression, then simplify it. |
| **Error finder** | Compare each term with its outline and select every mislabeled or misplaced group. |

Practice modes offer progressive hints, feedback, and unlimited questions. Choose sum of products (SOP), product of sums (POS), or both. You can also include don’t-care cells (X).

| Ranked challenge | Goal |
| --- | --- |
| **Time Attack** | Solve as many maps as possible in 1, 3, or 5 minutes, depending on difficulty. A wrong answer disqualifies the run. |
| **Daily** | Solve the shared puzzle as quickly as possible. A new puzzle opens at midnight UTC. |
| **Survival** | Solve a mix of timed problems with three lives. Each mistake or timeout costs a life. Review the solution before starting the next problem. |

Ranked challenges use a leaderboard name and run without hints. Time Attack has separate standings for standard and reverse runs.

### Learn and explore

- **Guided lessons** teach grouping, wraparound, and larger maps through ten exercises.
- **Sandbox** lets you build a map and compare your groups with the solver’s solution.
- **K-maps are donuts** shows why opposite edges touch. Unwrap a torus into a four-variable K-map or explore the layers of five- and six-variable maps.

### Solving a map

Easy uses 2–3 variables, Medium uses 4, and Hard uses 5–6. Progressive practice moves up after streaks of 5 and 10 correct answers.

Group the 1s for SOP or the 0s for POS. Groups can overlap and wrap around edges. X cells can take either value. Hover over a group or term to highlight its counterpart, or click to keep it highlighted.

Enter SOP as `AB + A'B'` and POS as `(A+B)(A'+B')`. The solver minimizes the number of groups first, then the total number of literals. It accepts any equally minimal solution.

## Run locally on Windows

Use PowerShell, Python 3.12 via uv, and Node.js 22.12 or later. Start both terminals in the repository root. Leave `DATABASE_URL` and `POSTGRES_URL` unset to use a separate local SQLite database.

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

Open [the local game](http://localhost:5183/kmapgameee/). Vite forwards API requests to Django on port 8000. Leave `VITE_API_BASE_URL` unset to use this proxy.

On later runs, skip environment creation and dependency installation. Set `KMAP_SQLITE_PATH` in each new backend terminal. Press Ctrl+C to stop each server.

### Checks

Run Django’s checks from `backend/` with the same local database settings.

```powershell
.\env\Scripts\python.exe manage.py check
.\env\Scripts\python.exe manage.py makemigrations --check --dry-run
.\env\Scripts\python.exe manage.py test kmap
```

Run the frontend tests, linter, and build from `frontend/`.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Deployment

The [React frontend](frontend/) uses Vite and handles interactive maps, lessons, and visualizations. The [Django REST Framework backend](backend/kmap/) generates questions, grades answers, and manages ranked sessions and leaderboards.

[Docker Compose](docker-compose.yml) connects both services to Traefik through the external `proxy` network. Traefik routes `/kmapgameee/` to Vite on port 5183 and strips `/kmapgameee/api` before forwarding API requests to Django on port 8000. Both ports are internal.

### Configuration and storage

| Setting | Purpose |
| --- | --- |
| `KMAP_API_TARGET` | Destination for Vite’s development proxy. Defaults to `http://127.0.0.1:8000`. |
| `VITE_API_BASE_URL` | Overrides the API base URL used by the browser. |
| `SECRET_KEY` | Shared Django signing key. Keep it private and stable across workers and restarts so practice tokens remain valid. |
| `KMAP_SQLITE_PATH` | Custom SQLite file. Relative paths resolve under `backend/`. |
| `DATABASE_URL` or `POSTGRES_URL` | Database connection URL. `DATABASE_URL` takes precedence, followed by `POSTGRES_URL`, then SQLite. |

By default, Django initializes `backend/.kmap-data/db.sqlite3` from `backend/db.sqlite3` and keeps a snapshot in `backend/.kmap-data/before-upgrade.sqlite3`. The project’s `runserver` command applies pending migrations before serving requests. Explicit database settings bypass the initial copy.

Compose mounts the `kmap-leaderboards` volume at `/app/server/.kmap-data`. Preserve this volume across deployments and back it up to retain scores.

The campus deployment uses this repository as a Git submodule. Keep the bundled `backend/db.sqlite3` and tracked Python 3.12 `.pyc` files unchanged so the parent repository can update the checkout safely.

## API

The [Django routes](backend/kmap/urls.py) accept and return JSON. Paths below are relative to `/kmapgameee/api` through Vite or Traefik, or to `http://127.0.0.1:8000` when calling Django directly.

| Area | POST | GET |
| --- | --- | --- |
| Practice | `/user`, `/game`, `/regenerate-practice` | |
| Daily | `/user`, `/game`, `/finish-timed` | `/daily-challenge`, `/daily-leaderboard` |
| Time Attack | `/start-time-attack`, `/check-time-attack`, `/finish-time-attack` | `/time-attack-leaderboard` |
| Survival | `/start-survival`, `/check-survival`, `/resume-survival`, `/next-survival` | `/survival-leaderboard` |
| Sandbox solver | `/tutorial-solve` | |

### Practice requests

Practice is stateless. Send a JSON body to `POST /user` to get a question and a signed `practice_token`. The form codes are `min` for SOP and `max` for POS.

```json
{ "difficulty": "medium", "forms": ["min"], "allow_dont_cares": true }
```

Submit the token and your answer to `POST /game`. Replace the sample expression with your solution to the generated map.

```json
{ "type": 0, "user": { "practice_token": "<token>", "answer": "AB + A'B'" } }
```

| Mode | Option on `POST /user` | Answer fields inside `user` on `POST /game` |
| --- | --- | --- |
| Practice | Default | `answer` |
| Reverse K-map | `"reverse": true` | `groups`, `term_indices` |
| Optimize it | `"mode": "optimize"` | `answer`, `map_terms` |
| Error finder | `"mode": "error"` | `error_indices` |

Cell numbers match the map labels. Term and group indices start at zero. Graded responses include feedback and the next question in `next_user`.

### Ranked sessions

Django stores ranked sessions and enforces deadlines. Daily uses `POST /user` with a `username` and `"difficulty": "timed"`, then submits a `session_id` in place of the practice token. Time Attack and Survival use their own start endpoints and require both `session_id` and `question_id` when checking answers.

## Original Credits

- **Adelson Chua** — The Dreamer
- **Lawrence Quizon** — The Mastermind
- **Francois Abedejos** — Pioneering Developer
- **Shaira Rodriguez** — Feature developer (Expansion pack 1)
- **Isaac Sy** — Feature developer (Expansion pack 2)
