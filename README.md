# Case 04 · Group expense splitting

An expense ledger for a fixed group of fictional participants. The web interface shows each expense's split, the expense history, and participant balances. The API distributes leftover cents in ascending participant ID order and keeps reversed expenses in the history. [Case 04 brief](https://github.com/Alvorada-Dev/desafios-tecnicos/blob/main/casos/04-divisao-de-despesas.md) · [Alvorada challenge instructions](https://github.com/Alvorada-Dev/desafios-tecnicos/blob/main/README.md)

| Item | Details |
| --- | --- |
| Focus | Architecture and testing of a full-stack TypeScript application, with an emphasis on expense splitting and reversal rules. |
| Stack | NestJS with Express for the API. Next.js, React, and Material UI for the web interface. |
| Time spent | 4 hours |
| Video | [Presentation](https://www.youtube.com/watch?v=gSuYzOFHkqc) |

## Installation and setup

### Prerequisites

- Docker Engine or Docker Desktop.
- Docker Compose v2, available through the `docker compose` command.

Node.js, npm, and the project dependencies are installed inside the Docker images; they are not required on the host machine.

### Docker

Docker Compose is the recommended way to run the complete system. It starts the NestJS API on port `3000` and the Next.js web app on port `3001`. No Redis or database container is required because the ledger is intentionally in memory.

```bash
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

> Any required changes to the `.env` files can be made before starting the containers.

```bash
docker compose up -d --build
```

The `cp -n` commands create the environment files without overwriting existing ones. The Dockerfiles pin Node.js `26.13.1` and npm `11.20.0`, install dependencies inside Docker, and keep Node.js and npm out of the host requirements. The dependency jobs populate the host `node_modules` directories for editor and test tooling. The `.dockerignore` files keep dependencies, build output, reports, and logs out of the image build context.

## Running the Project

Open the frontend at [http://localhost:3001](http://localhost:3001). The frontend uses a same-origin `/api` proxy inside the Next.js container, so the browser never needs to resolve the internal Compose hostname `backend`.

The API is available at [http://localhost:3000/ledger](http://localhost:3000/ledger).

Check the service status with:

```bash
docker compose ps
```

Use these commands to control individual services:

| Action | Command |
| --- | --- |
| Start the backend | `docker compose start backend` |
| Restart the backend and clear the in-memory ledger | `docker compose restart backend` |
| Restart the frontend | `docker compose restart frontend` |

To reset the in-memory ledger at any time, restart the backend:

```bash
docker compose restart backend
```

Compose mounts the `.env` files read-only into the matching containers. Restart the affected service after changing environment variables; changes to `NEXT_PUBLIC_*` or `BACKEND_URL` also require rebuilding the frontend because Next.js embeds them during its build.

## Tests

Run the tests after the Docker stack is running. The default Compose stack starts the application, the dependency-sync jobs, and an idle Playwright container. The `tests` profile is separate because `backend-test` and `frontend-test` are auxiliary images with the source code and development dependencies needed for automated checks.

Run the backend unit tests, backend HTTP integration tests, and frontend unit tests with:

```bash
# Backend unit tests
docker compose --profile tests run --rm backend-test npm test

# Backend HTTP integration tests, including rate-limit responses
docker compose --profile tests run --rm backend-test npm run test:e2e

# Frontend unit tests
docker compose --profile tests run --rm frontend-test npm test
```

Run the browser end-to-end suite in the Playwright container:

```bash
bash scripts/test-e2e-docker.sh
```

The browser suite is headless. The script restarts `backend` before the suite to clear the in-memory ledger and restarts it again afterward, including when a test fails. The restart is performed by the host shell; the Playwright container does not need access to the Docker daemon. The `playwright` service uses the frontend Dockerfile's Playwright target, which includes Chromium, operating-system browser libraries, and test dependencies; it does not start duplicate NestJS or Next.js processes.

The backend is in memory, so restart it before any suite when a clean ledger is required.

Mutation tests run in the same Docker test images:

```bash
docker compose --profile tests run --rm backend-test npm run test:mutation
docker compose --profile tests run --rm frontend-test npm run test:mutation
```

The backend HTTP integration suite verifies that the write limit returns `429` and exposes `Retry-After` metadata.

For additional static and production checks, run:

```bash
docker compose --profile tests run --rm backend-test npm run lint
docker compose --profile tests run --rm frontend-test npm run typecheck
docker compose --profile tests run --rm backend-test npm run build
docker compose --profile tests run --rm frontend-test npm run build
```

### Three representative tests

1. **Leftover cents and input order.** Splitting 101 cents among `A`, `B`, and `C` should produce shares of `34`, `34`, and `33` cents for two different input orders. The test catches incorrect rounding and allocation based on selection order. [Split unit test](backend/src/ledger/calculations/expense-split.spec.ts) · [Implementation](backend/src/ledger/calculations/expense-split.ts)
2. **Reversing one of two active expenses.** In the official example, reversing `E1` should leave balances of `−30`, `+60`, and `−30` cents, preserve `E1`'s shares, and keep `E2` active. Repeating the reversal should return `already_reversed` and leave the ledger unchanged. The test catches reversals that undo another expense or change the ledger on a repeat request. [HTTP integration test](backend/test/ledger.e2e-spec.ts) · [Implementation](backend/src/ledger/ledger.service.ts)
3. **Recording, reversing, and reusing an expense through the UI.** The Playwright test records an exact split, records an uneven split with a different beneficiary order, reverses only the first expense, and attempts to reuse its ID. The expected result is that the original shares remain visible, the second expense stays active, the UI shows the conflict, and the balances remain unchanged. The test catches broken frontend/API integration, incorrect rendering, stale state after a reversal, and duplicate-ID handling. [Playwright test](frontend/tests/ledger.spec.ts) · [Implementation](frontend/src/features/ledger/ledger-board.tsx)

## API

The fixed group is `A = Alex`, `B = Ben`, and `C = Chris`. The API uses integer cents in `amountInCents`; the interface accepts and displays US dollars. A positive balance means the participant should receive money, and a negative balance means the participant should pay.

The main API operations are:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/ledger` | Read participants, expenses, splits, statuses, and balances. |
| `POST` | `/expenses` | Record an expense with `id`, `payerId`, `amountInCents`, and `beneficiaryIds`. |
| `POST` | `/expenses/:id/reversal` | Reverse an expense while retaining it in the history. |

### Rate Limit

The API limits requests per client address. Reads allow up to 60 requests per minute. Creating or reversing an expense allows up to 10 requests per minute. When a limit is exceeded, the API returns `429 Too Many Requests` with a `Retry-After` header. Successful responses include `X-RateLimit-*` headers. The counters are in memory and are intended for this single-instance exercise; a multi-instance deployment should use shared storage or an edge/API gateway.

## Rules

- The interface sends beneficiaries in the order in which they are selected.
- The API sorts beneficiary IDs before calculating and storing the shares. When the split has leftover cents, they are assigned to the lowest participant IDs, regardless of click order.
- The stored shares therefore appear in ascending participant-ID order. For example, selecting Chris (`C`) before Ben (`B`) still gives the extra cent to Ben (`B`).

## Demo

Run `docker compose restart backend` so the in-memory ledger is empty. Then open the **New expense** form and record these two expenses.

| Expense ID | Amount ($) | Payer | Beneficiaries in selection order | Expected split |
| --- | ---: | --- | --- | --- |
| `DEMO-1` | `10.01` | Alex | Chris, Ben | Ben `$5.01` and Chris `$5.00` |
| `DEMO-2` | `3.00` | Chris | Alex, Chris | Alex `$1.50` and Chris `$1.50` |

After recording both expenses, click **Reverse expense** on `DEMO-1`. Check that it shows **Reversed** with the original split and that `DEMO-2` remains **Active**. Try recording `DEMO-1` again with the same details. The form shows `An expense with this ID already exists.` and the balances stay the same.

| Step | Alex | Ben | Chris |
| --- | ---: | ---: | ---: |
| After recording `DEMO-1` | `+$10.01` | `−$5.01` | `−$5.00` |
| After recording `DEMO-2` | `+$8.51` | `−$5.01` | `−$3.50` |
| After reversing `DEMO-1` | `−$1.50` | `$0.00` | `+$1.50` |
| After trying to reuse `DEMO-1` | `−$1.50` | `$0.00` | `+$1.50` |

The balances add up to zero at every step. Chris is selected first, and Ben's share gets the extra cent because Ben's ID comes first.

## Two implementation decisions

1. **Calculate balances from active expenses.** Instead of maintaining running totals and adjusting them during reversals, I calculate balances from active expenses on each read. The two-expense scenario and repeated reversal confirmed that reversing one expense preserves the other; the trade-off is that read cost grows with the ledger. [Balance calculation](backend/src/ledger/calculations/balance-projection.ts) · [Ledger service](backend/src/ledger/ledger.service.ts)

   **Alternative considered:** I could have maintained a running balance and changed it on every operation. I preferred recalculating balances from active expenses because an accumulated balance could introduce inconsistencies and make reversals more delicate. The cost is that each read traverses the expense history.
2. **Use AI within a Red-Green-Refactor workflow.** Codex helped generate the implementation and tests, but each behavior followed the TDD cycle: write a failing test, implement the minimum change, and refactor. Mutation testing and review against the requirements checked that the generated tests exercised the intended behavior.

## Intentional limitations

- **No authentication or authorization.** The challenge does not define users or permissions, so any client that can reach the API can read the ledger, record expenses, and reverse them.
- **No cache.** The ledger is small and mutable, so the API recalculates balances from active expenses on each read instead of introducing cache invalidation. A cache could help a read-heavy, larger deployment.
- **No pagination or filters.** `GET /ledger` returns the complete expense history and all balances. Pagination or filtering would be appropriate if the history became large.

## Architecture

This is a small full-stack application with two separate processes. The NestJS backend owns the in-memory ledger, validation, expense splitting, reversal rules, balance projection, and the primary rate limit. The Next.js frontend consumes the HTTP API and presents the expense form, history, splits, statuses, and participant balances.

The initial architecture was defined before implementation. During development, I revised the boundary between transport validation and business rules: DTOs validate and normalize HTTP inputs, while the ledger service enforces domain invariants before recording an expense. That change caused some rework, but produced clearer responsibilities and better HTTP tests.

The backend also applies a global exception filter so validation and domain errors use a consistent response envelope with `statusCode`, `code`, and `message`.

## Development process and verification

The implementation followed the **Red-Green-Refactor** cycle. For each behavior, I first described the expected behavior in a failing test (**Red**), implemented the minimum code needed to pass it (**Green**), and then improved the design while keeping the tests passing (**Refactor**). I applied this loop to both unit tests and HTTP integration tests.

The test and validation tools were:

- Backend unit tests: Vitest.
- Backend HTTP integration tests: Vitest with Supertest against the NestJS application.
- Frontend unit tests: Vitest with Testing Library and jsdom.
- Browser tests: Playwright against the built frontend and a real backend instance.
- Mutation testing: StrykerJS with `@stryker-mutator/vitest-runner` in both the backend and the targeted frontend logic.
- Static and framework validation: TypeScript, Oxlint, NestJS-specific guidance, and production builds.

Mutation testing was used to evaluate the test suite's ability to detect regressions. StrykerJS creates small artificial changes, called mutants, in the production code. A strong test suite should detect and “kill” those mutants; a surviving mutant indicates a behavior that may need a stronger assertion or, sometimes, an equivalent change with no observable effect.

## Use of AI

This project followed an AI-first workflow. Codex was used to develop the system with Test-Driven Development and the Red-Green-Refactor cycle, implement the features, generate the backend and frontend tests, create the Docker infrastructure and rate limiter, and finalize this README. The tests were based on the identified use cases and were reviewed against the expected invariants before being executed.

The code was reviewed with framework-specific skills for Next.js, and the frontend also received a dedicated code review. Mutation testing was important for validating that the generated tests were actually checking the intended behavior. StrykerJS exposed gaps in assertions for API error messages, the first reversal response, default money formatting, and missing API configuration; those assertions were strengthened and the mutation suites were rerun.

The README was finalized with AI assistance according to the challenge requirements, covering installation, execution, demonstrations, tests, implementation decisions, architecture, development process, and use of AI.
