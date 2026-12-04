# Contributing to StemUp

Work is organised by **feature ID** (see [`FEATURES.md`](./FEATURES.md)). Each piece of work covers exactly one ID, so several people can work in parallel without stepping on each other.

## 1. Pick a feature

1. Open `FEATURES.md` and choose an ID whose status is `Planned` (or `Parked`, if you are resuming it).
2. Read its row: the **Code** column lists the files you are expected to touch, the **Tests** column lists the tests that must keep passing, and **Notes** lists dependencies.
3. Read the matching task in `IMPLEMENTATION_ROADMAP.md` for the acceptance criteria.
4. If the work needs files outside the listed code, say so in the pull request description.

## 2. Branch

Use one branch per feature ID, cut from an up-to-date `main`:

```
git checkout main
git pull origin main
git checkout -b feature/EVT-04-paid-event-tickets
```

Prefixes: `feature/` for new behaviour, `fix/` for bug fixes, `docs/` for documentation only. Always put the ID right after the prefix.

## 3. Commit

* One logical change per commit.
* Subject in the imperative, written as a feature or fix: `Add per-day food stock`, `Fix ticket registration without payment`.
* End the body with the feature ID as a trailer:

```
Add per-day food stock

Orders now reduce stock only for their serving date.

Refs: FOOD-03
```

* Never commit `.env`, database connection strings, passwords or API keys. The repository is public. Check the staged diff before every commit:

```
git diff --cached
```

## 4. Test

Before opening a pull request:

```
npm test
npm run build
```

`TEST_DATABASE_URL` may only point at the Neon **`stemup-test`** database: the integration suite deletes everything in it. Never point it at the demo database (`neondb`). See [`docs/TEST_ENVIRONMENT.md`](./docs/TEST_ENVIRONMENT.md).

New behaviour needs a test. Name new tests with the next free `TC-`, `SEC-` or `PG-` number and add them to [`TEST_CASES.md`](./TEST_CASES.md) with the feature ID.

## 5. Pull request

* **Title:** `[FOOD-03] Add per-day food stock`
* **Description:** what changed, how it was tested, and anything a reviewer should check.
* In the same pull request, update:
  * the feature's row in `FEATURES.md` (status, code, tests, notes)
  * the roadmap task status in `IMPLEMENTATION_ROADMAP.md`
  * any affected docs (`API_DOCUMENTATION.md`, `DATABASE_SCHEMA.md`, `TEST_CASES.md`, `README.md`)
* Review the full diff, then merge (squash or merge commit) and pull `main`.

## 6. Adding a new feature

If something is not in `FEATURES.md` yet, add a row with the next free number in its area and status `Planned` before starting. IDs are never renumbered or reused.
