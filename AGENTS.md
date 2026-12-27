# AGENTS.md — SHPE UH Website

Setup is in `README.md`.

## Commands

Run backend commands from `backend/` with `.venv` active, and frontend commands from `frontend/`.

- Database: `docker compose up -d` (needed for the backend and tests)
- Backend: `pip install -r requirements-dev.txt`, `alembic upgrade head`, `python main.py`
- Scripts in `backend/scripts/`: `python -m scripts.seed` (not `python scripts/seed.py`, which breaks imports)
- All backend tests: `python -m pytest tests/`
- One test file: `python -m pytest tests/shop_tests/test_dues_rules.py`
- Frontend: `npm install`, `npm run dev`
- Frontend checks: `npm run lint && npm run build` (there are no frontend tests)

## Conventions

- Branch from `dev` and open PRs into `dev`. `main` is the live site.
- Change only what was asked. Mention unrelated problems instead of fixing them.
- Store naive UTC using `utcnow()`. On the frontend, parse with `new Date(value + 'Z')`.
- Edit committees and the org chart in `chapter_data.py`, not `seed.py` or `bootstrap.py`.
- Read `ENVIRONMENT` and `SQUARE_ENVIRONMENT` through the helpers in `config.py`.
- Call the API through `src/api/`, never `fetch` or raw axios. Don't send `authHeaders()` to public endpoints.
- Call `useDocumentTitle` in every page, or the previous page's title stays.
- Put cart rules in `CartContext.addItem`; the cart has several entry points.
- Use the color tokens and `--header-height` from `src/styles.css`. Don't give pages their own header offset.
- In tests, use `limit_count()` for rate limits and dates relative to `utcnow()`.

## Gotchas

**Database**
- Import new models in `database.py`, or their tables are missing from migrations and tests.
- Alembic autogenerate misses enum changes. Write those by hand.
- Passing tests don't prove a migration works; tests build tables straight from the models.
- Anything on `UserBase` can be set through public `POST /signup`. Keep fields like `role` and `points` off it.
- Roles are stored by enum *name*, but the API returns the *value*. Don't query by display value.

**Backend**
- Many `async def` routes make blocking database calls. Don't copy that; it freezes the server for everyone.
- Use `''`, not `'/'`, for a prefixed router's root. The redirect breaks in production.
- Changing an event's `start_time` requires `reschedule_reminders()`.
- Event queries must use the soft-delete filter in `services/event_services.py`.
- `send_email` returns `False` when nothing was sent. Check it.
- New external services need an autouse `disable_*` fixture in `conftest.py`, or tests use live credentials.

**Frontend**
- The About page roster is hardcoded in `about.jsx`; role changes don't update it.
- With `usePagination`, compute counts from the full array, not `pageItems`.
- Cart prices in localStorage can be old. Confirm them with the server before showing a total.

## Decisions

- Rate limits are sized for a whole meeting sharing one campus IP, not one person.
- Run one backend worker, because rate-limit counts live in process memory.
- `User.has_paid_dues` is stored, not calculated. Only `reset_dues.py` clears it.
- Shop products are soft-deleted, never hard-deleted.
- Drive uploads use one OAuth login; the event sheet and Forms points import share another (`POINTS_OAUTH_*`, keep it after Forms is retired); the dues sheet uses a service account. They aren't interchangeable.
- The event sheet's year comes from its spreadsheet title, never from today's date.
- `MAX_REQUEST_BODY_BYTES` must stay above 6 MB, because a gallery upload can hold three 2 MB photos.
