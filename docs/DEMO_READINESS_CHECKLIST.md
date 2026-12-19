# FlowEngine — Pre-Interview Demo Readiness Checklist

## 1. Pre-Interview Environment Checklist
- [ ] **Docker Desktop** is open and running.
- [ ] **Containers Healthy**: Run `docker compose up -d --wait` and confirm both `workflow-engine-postgres` (port `5433`) and `workflow-engine-redis` (port `6379`) are `Healthy`.
- [ ] **Database Migrated & Seeded**:
  - `npm run prisma:generate`
  - `npm --prefix backend run prisma:migrate:deploy`
  - `npm run prisma:seed`
- [ ] **Automated Tests Pass**: Run `npm test` (`12/12` tests passing in `backend/tests/workflow-engine.test.ts`).
- [ ] **Clean Demo State (Optional)**: If you ran previous practice runs, clear old runs/messages or note their counts before starting.

## 2. Startup Checklist (4 Terminals)
- [ ] **Terminal 1**: Docker infra verified (`docker ps` shows `workflow-engine-postgres` and `workflow-engine-redis` Up/Healthy).
- [ ] **Terminal 2**: `npm run dev:api` → prints `Workflow Engine API listening on http://localhost:3001`.
- [ ] **Terminal 3**: `npm run dev:worker` → prints `Starting Workflow Engine Worker...` and `Startup recovery complete: ...`.
- [ ] **Terminal 4**: `npm run dev:frontend` → Vite running at `http://localhost:5173`.
- [ ] **Browser**: Open `http://localhost:5173` in Chrome (confirm Dashboard loads with `Total Workflows: 2`, `Active Workflows: 2`, and zero console/CORS errors).

## 3. Live Demonstration Checklist (React UI Only)
- [ ] **Dashboard (`/`)**: Show 6 live metric cards and Recent Workflow Runs table.
- [ ] **Workflow Builder (`/workflows/new`)**: Create `Demo High-Value Order Follow-up` (`new_order`, `condition: amount > 500`, `branch`, `wait: 60 seconds`, `message`), set Start Step, click **Save & Activate**.
- [ ] **High-Value Order ($750)**: On `/workflows`, click **Run** → paste Rahul's `$750` JSON → click **Trigger Active**.
- [ ] **Observe `WAITING` (`/runs/:id`)**: Confirm `status: WAITING`, `currentStepId`, and `nextRunAt` (~60s ahead).
- [ ] **Observe `COMPLETED`**: Wait 60s (or run Recovery Checklist below) → confirm `status: COMPLETED` and 4 `COMPLETED` steps.
- [ ] **Low-Value Order ($200)**: Trigger Amit's `$200` JSON → confirm immediate `COMPLETED` with `wait` and `message` skipped.
- [ ] **Message Logs (`/messages`)**: Click **Refresh** → confirm 1 `SENT` message for Rahul (`ORD-1001`) with `idempotencyKey`, and 0 for Amit.
- [ ] **AI Generator (`/ai-generator`)**: Click **Generate Workflow** → show validated preview.

## 4. Crash & Restart Recovery Checklist
- [ ] Trigger Rahul's `$750` order → confirm **`WAITING`** on `/runs/:id`.
- [ ] Switch to **Terminal 3 (Worker)** and press **`Ctrl+C`**.
- [ ] Wait until `nextRunAt` passes (60+ seconds).
- [ ] Restart worker: `npm run dev:worker`.
- [ ] Point out terminal log: `resumedWaitingDue: 1`.
- [ ] Verify `/runs/:id` updates to **`COMPLETED`** and `/messages` (**Refresh**) shows **exactly 1** message for that run.
