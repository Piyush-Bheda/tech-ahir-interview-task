# FlowEngine — Complete Live Interview Demo Guide (React Frontend Only)

This guide lets you demonstrate **FlowEngine** end-to-end using **only the React Dashboard** (`http://localhost:5173`), with optional supporting evidence from Chrome DevTools, the worker terminal, and PostgreSQL when needed. Every route, button label, field name, and API mapping below is verified against `frontend/src/` and `backend/src/`.

---

## A. Application Startup

### 1. Start Docker Desktop
Open **Docker Desktop** on Windows and wait until it shows **Running**.

### 2. Start PostgreSQL & Redis + Initialize Database (Terminal 1)
```bash
docker compose up -d --wait
npm run prisma:generate
npm --prefix backend run prisma:migrate:deploy
npm run prisma:seed
```
- **PostgreSQL** (`workflow-engine-postgres`) runs on `localhost:5433` (mapped `5433:5432` in `docker-compose.yml`).
- **Redis** (`workflow-engine-redis`) runs on `localhost:6379`.
- **Seeded Workflows** (`backend/prisma/seed.ts`):
  - `High-Value Order Follow-Up` (`new_order`, `ACTIVE`, 1-day wait)
  - `Quick Manual Onboarding Sequence` (`manual`, `ACTIVE`, 5-second wait)

### 3. Start Backend API, Background Worker, and React Frontend (3 Separate Terminals)
- **Terminal 2 — Backend API (`http://localhost:3001`)**:
  ```bash
  npm run dev:api
  ```
- **Terminal 3 — Background Worker (BullMQ + Startup Recovery)**:
  ```bash
  npm run dev:worker
  ```
- **Terminal 4 — React Frontend (`http://localhost:5173`)**:
  ```bash
  npm run dev:frontend
  ```

Open **`http://localhost:5173`** in Chrome.

---

## B. Understanding the React Dashboard (Actual Routes & Components)

| Page Name | Route | API Endpoints Called | UI Components & User Actions | Auto-Refresh |
|---|---|---|---|---|
| **Dashboard** | `/` | `GET /api/dashboard/stats` | 6 metric cards (Total Workflows, Active Workflows, Total Executions, Successful Runs, Failed Runs, Messages Sent), Recent Workflow Runs table with `Inspect` links, `AI Generator` and `New Workflow` buttons. | Every 5s |
| **Workflows** | `/workflows` | `GET /api/workflows`, `PATCH /api/workflows/:id/status`, `DELETE /api/workflows/:id`, `POST /api/workflows/:id/trigger`, `POST /api/workflows/:id/test` | Table with Name, Trigger, Steps count, Status badge, Last Execution link. Actions per row: **Run** (opens JSON trigger modal with `Test Run` & `Trigger Active`), **Power** (Activate/Deactivate), **Edit** (`/workflows/:id/edit`), **Delete**. | On load / action |
| **Workflow Builder** | `/workflows/new`, `/workflows/:id/edit` | `GET /api/workflows/:id`, `POST /api/workflows`, `PUT /api/workflows/:id` | Metadata form (Name, Trigger Type, Description, Start Step), `+ condition`, `+ branch`, `+ task`, `+ wait`, `+ message` buttons, per-step config forms, `Next Step` / `If True` / `If False` selectors, live JSON preview, `Save Draft` & `Save & Activate`. | N/A |
| **AI Generator** | `/ai-generator` | `POST /api/ai/generate-workflow`, `POST /api/workflows` | Natural-language textarea, `Generate Workflow` button, preview with editable Name & Trigger Type, step cards, `Save & Edit in Builder`, `Save & Activate`. | N/A |
| **Executions** | `/runs` | `GET /api/runs` | Run history table (Run ID, Workflow, Status, Current Step, Next Run At, Created, `Inspect` link) + `Refresh` button. | Every 4s |
| **Run Detail** | `/runs/:id` | `GET /api/runs/:id` | Status badge, Error banner (if failed), 4 summary cards (Current Step, Next Run At, Started At, Completed At), Step-by-Step Execution cards (type, stepId, attempts, status, output JSON), Trigger Payload & Execution Context JSON panels, `Refresh` button. | Every 3s |
| **Message Logs** | `/messages` | `GET /api/messages` | Table with Recipient, Subject & Content, Workflow Run link, Status, Idempotency Key, Sent At + `Refresh` button. | Manual (`Refresh`) |

---

## C. Complete Live Demonstration (React UI Only)

### Demo 1: Dashboard (`/`)
1. Open `http://localhost:5173`.
2. Show the 6 live metric cards and the Recent Workflow Runs table.
3. **Explain**: *"Every number here comes live from PostgreSQL via `GET /api/dashboard/stats`, polling every 5 seconds. Nothing is stored in frontend memory."*

### Demo 2: Workflow Management & Creation (`/workflows` -> `/workflows/new`)
1. Click **Workflows** in the left sidebar (`/workflows`). Point out the 2 seeded workflows (`High-Value Order Follow-Up` and `Quick Manual Onboarding Sequence`).
2. Click **Create Workflow** (`/workflows/new`) to build our **60-Second Live Demo Workflow**:
   - **Workflow Name**: `Demo High-Value Order Follow-up`
   - **Trigger Type**: `New Order (new_order)`
   - **Description**: `If order > $500, wait 60s, then send follow-up`
   - Delete the default `task` step (click the trash icon), then add 4 steps using the `+` buttons:
     1. **`+ condition`**: Name = `Check Amount > $500`, Field = `amount`, Operator = `Greater Than`, Value = `500`.
     2. **`+ branch`**: Name = `VIP Branch`, Condition Step = `Check Amount > $500`.
     3. **`+ wait`**: Name = `Wait 60 Seconds`, Duration = `60`, Unit = `Seconds`.
     4. **`+ message`**: Name = `Send Follow-up`, Recipient = `{{customerEmail}}`, Subject = `Thank you for order #{{orderId}}!`, Content = `Hi {{customerName}}, thank you for your ${{amount}} order!`.
   - Wire the connections:
     - Set **Start Step** (top card) = `Check Amount > $500`.
     - On `Check Amount > $500`, set **Next Step** = `VIP Branch`.
     - On `VIP Branch`, set **If True → Next Step** = `Wait 60 Seconds`, and **If False → Next Step** = `End Workflow`.
     - On `Wait 60 Seconds`, set **Next Step** = `Send Follow-up`.
     - On `Send Follow-up`, leave **Next Step** = `End Workflow`.
   - Point out the live **Workflow Definition Preview** JSON on the right.
3. Click **Save & Activate**. You return to `/workflows` where the new workflow appears as `ACTIVE`.
4. **Explain**: *"Before saving, the backend validates the schema with Zod and runs DFS cycle detection so broken links or infinite loops are rejected."*

### Demo 3: High-Value Order Workflow ($750)
1. On `/workflows`, click **Run** on `Demo High-Value Order Follow-up`.
2. In the Trigger modal, enter:
   ```json
   {
     "orderId": "ORD-1001",
     "amount": 750,
     "customerName": "Rahul",
     "customerEmail": "rahul@example.com"
   }
   ```
3. Click **Trigger Active**. The UI automatically navigates to `/runs/<runId>`.
4. **Immediately observe on Run Detail (`/runs/:id`)**:
   - Status badge shows **`WAITING`** (violet).
   - **Current Step** shows `step_...` (the wait step).
   - **Next Run At** shows a timestamp 60 seconds in the future.
   - Under **Step-by-Step Execution**, `condition` (`matched: true`) and `branch` (`branchTaken: "true"`) are `COMPLETED`, and `wait` is `WAITING`.
5. **Explain**: *"Notice the API returned immediately and the worker is not sleeping. It persisted `nextRunAt` in PostgreSQL and scheduled a delayed BullMQ job in Redis."*
6. Wait ~60 seconds (the page auto-refreshes every 3 seconds).
7. **Observe final state**:
   - Status badge changes to **`COMPLETED`** (emerald).
   - **Completed At** populates, **Current Step** becomes `—`.
   - The `wait` and `message` steps are `COMPLETED`.

### Demo 4: Conditional Branching — Low-Value Order ($200)
1. Click **Workflows** (`/workflows`), click **Run** on `Demo High-Value Order Follow-up`.
2. Enter Amit's low-value payload:
   ```json
   {
     "orderId": "ORD-1002",
     "amount": 200,
     "customerName": "Amit",
     "customerEmail": "amit@example.com"
   }
   ```
3. Click **Trigger Active** -> navigates to `/runs/<runId>`.
4. **Observe**:
   - Status immediately becomes **`COMPLETED`**.
   - Under **Step-by-Step Execution**, only `condition` (`matched: false`) and `branch` (`branchTaken: "false"`, `nextStepId: null`) appear.
   - The `wait` and `message` steps were **skipped**.

### Demo 5: Execution History & Run Details (`/runs` & `/runs/:id`)
1. Click **Executions** (`/runs`) to show all runs with status badges, current step, and `nextRunAt`.
2. Click **Inspect** on Rahul's completed run to show `StepExecution` attempts (`attempts: 1`), `output` JSON, **Trigger Payload**, and **Execution Context** (`lastConditionResult`, `lastBranchTaken`, `lastMessageId`).

### Demo 6: Message Logs (`/messages`)
1. Click **Message Logs** (`/messages`), then click **Refresh** (note: `MessagesPage` does not auto-poll).
2. Verify Rahul's message (`rahul@example.com`, `Thank you for order #ORD-1001!`, `SENT`, and `Idempotency Key` = `<runId>:<stepId>`).
3. Point out that **no message** exists for Amit (`amit@example.com`).
4. **Important Disclosure**: *"In this prototype, message delivery is simulated and stored in PostgreSQL rather than sent through a real SMTP/SendGrid server."*

### Demo 7: AI Workflow Generation (`/ai-generator`)
1. Click **AI Generator** (`/ai-generator`).
2. Keep or enter the prompt: `"When a new order arrives, if the amount is above $500, wait 1 day and send a follow-up email."`
3. Click **Generate Workflow**.
4. Show the generated steps (`condition`, `branch`, `wait`, `message`) and `Source: deterministic_fallback` (or `llm` if `AI_API_KEY` is set).
5. Show that you can edit the Name/Trigger Type or click **Save & Edit in Builder** before activating.
6. **Explain**: *"The workflow engine never executes unvalidated AI output—every generated definition passes the exact same Zod + graph validator before preview or save."*

---

## D. Crash and Restart Recovery Demonstration (React UI + Worker Terminal)

1. Go to `/workflows` and trigger `Demo High-Value Order Follow-up` with Rahul's `$750` payload.
2. On `/runs/:id`, confirm status is **`WAITING`** and note **Next Run At**.
3. Switch to **Terminal 3 (Worker)** and press **`Ctrl+C`** to simulate a worker crash.
4. Wait ~60 seconds until **Next Run At** has passed. (Show the React UI—the run remains safely in `WAITING` because the worker is down.)
5. Restart the worker in Terminal 3:
   ```bash
   npm run dev:worker
   ```
6. Show the startup recovery log in Terminal 3:
   `Startup recovery complete: { scannedRuns: 1, resumedPendingOrRunning: 0, resumedWaitingDue: 1, rescheduledWaitingFuture: 0 }`
7. Look back at `/runs/:id` (auto-refreshes every 3s, or click **Refresh**): status becomes **`COMPLETED`**.
8. Go to **Message Logs** (`/messages`), click **Refresh**, and verify **only 1** message was recorded for that `runId`.
9. **Explain**:
   - Why `setTimeout` fails: process restarts lose in-memory timers and block worker capacity.
   - Why BullMQ + Redis: non-blocking delayed job scheduling.
   - Why PostgreSQL: durable source of truth (`currentStepId`, `nextRunAt`, `StepExecution`).
   - Why idempotency: `Message.idempotencyKey` (`<runId>:<stepId>`) prevents duplicate rows on retry/recovery. *(Note: real external email providers also require provider-level idempotency or reconciliation.)*

---

## E. Supporting Verification with Chrome DevTools (Optional)

If the interviewer asks to see the network traffic behind the React UI:
1. Press **`F12`** in Chrome -> **Network** tab -> filter by **Fetch/XHR**.
2. Click any action in the React UI and inspect **Request URL**, **Method**, **Payload**, **Status**, and **Response** JSON:

| React UI Action | Method & Endpoint | Expected Status |
|---|---|---|
| Open Dashboard (`/`) | `GET http://localhost:3001/api/dashboard/stats` | `200 OK` |
| Save Workflow (`/workflows/new`) | `POST http://localhost:3001/api/workflows` | `201 Created` |
| Click `Trigger Active` | `POST http://localhost:3001/api/workflows/:id/trigger` | `202 Accepted` |
| View Run Detail (`/runs/:id`) | `GET http://localhost:3001/api/runs/:id` | `200 OK` |
| Open Message Logs (`/messages`) | `GET http://localhost:3001/api/messages` | `200 OK` |
| Click `Generate Workflow` | `POST http://localhost:3001/api/ai/generate-workflow` | `200 OK` |

- **If you see a CORS error**: Verify the frontend is opened at `http://localhost:5173` (not `127.0.0.1:5173`), matching `CORS_ORIGIN="http://localhost:5173"` in `backend/.env`.

---

## F. 5-Minute Interview Presentation Script

| Stage | Time | UI Action | What to Say (Natural Spoken English) | Technical Concept |
|---|---|---|---|---|
| **1. Intro & Architecture** | 0:00–0:45 | Stay on `/` | *"Hi! FlowEngine is a fault-tolerant workflow automation platform I built with React, Node/Express, PostgreSQL, and BullMQ/Redis. The key idea is that the API never runs workflows inline—it persists state in PostgreSQL and dispatches steps to background workers."* | Decoupled API + Worker |
| **2. Dashboard** | 0:45–1:15 | Show `/` cards | *"Here on the dashboard, we see live workflow and execution metrics pulled directly from PostgreSQL."* | Live DB observability |
| **3. Workflow Creation** | 1:15–2:00 | `/workflows/new` | *"Let's build a 60-second order workflow: if order amount > $500, branch to a 60-second wait, then send a follow-up message. Notice the live JSON preview—our backend validates this graph and checks for cycles before saving."* | Schema & DAG validation |
| **4. High-Value Run & Wait** | 2:00–2:45 | Trigger `$750` -> `/runs/:id` | *"I'll trigger it with a $750 order. Right away, the run enters `WAITING` with a `nextRunAt` timestamp. We never use `setTimeout`—BullMQ schedules a delayed job and frees the worker."* | Non-blocking delayed jobs |
| **5. Crash Recovery** | 2:45–3:45 | `Ctrl+C` worker -> wait -> restart | *"Now let's simulate a worker crash while it's waiting. Even after the 60s timer passes, the state is safe in PostgreSQL. When I restart the worker, startup recovery scans PostgreSQL, resumes the expired wait, sends the message once, and marks the run `COMPLETED`."* | Crash recovery & idempotency |
| **6. Branching & Messages** | 3:45–4:25 | Trigger `$200` -> `/messages` | *"With a $200 order, the condition evaluates to false, skips the wait and message, and completes immediately. In Message Logs, we see only Rahul's message with its unique idempotency key."* | Conditional branching |
| **7. AI & Closing** | 4:25–5:00 | `/ai-generator` | *"Users can also generate workflows from plain English, which are validated before saving. To scale this to 50,000 runs, we'd shard BullMQ queues, scale stateless workers horizontally, and use PgBouncer + partial indexes on PostgreSQL."* | Validated AI + scaling |

---

## G. Technical Interview Questions & Answers

1. **Why did you build FlowEngine?**
   - To solve reliable multi-step business automation where delays (hours/days) and process crashes must not lose state or send duplicate notifications.
2. **Why PostgreSQL + Redis + BullMQ instead of `setTimeout`?**
   - `setTimeout` dies on process restart and ties up memory. BullMQ/Redis handles distributed delayed job scheduling, while PostgreSQL provides durable relational state (`WorkflowRun`, `StepExecution`, `Message`) that survives Redis restarts.
3. **How does the workflow engine execute steps?**
   - Each step is a BullMQ job (`{ runId, stepId }`). `WorkflowEngine.processStep()` loads the run, atomically claims the step in PostgreSQL, runs `StepExecutor`, persists output + `executionContext`, and enqueues `nextStepId`.
4. **How does branching work?**
   - `condition` evaluates an operator (`greater_than`, `less_than`, `equal_to`, `not_equal_to`, `contains`) and stores `matched` in `executionContext`. `branch` reads that result and returns `trueStepId` or `falseStepId`.
5. **How does restart recovery work?**
   - On startup (`backend/src/worker.ts`), `RecoveryService.recoverIncompleteRuns()` queries PostgreSQL for `PENDING`, `RUNNING`, and `WAITING` runs. Due `WAITING` runs are re-enqueued immediately; future waits are re-enqueued for `nextRunAt - now`; already-`COMPLETED` steps are skipped without re-execution.
6. **How do you prevent duplicate execution and duplicate messages?**
   - `StepExecution` has `@@unique([runId, stepId])` and atomic `updateMany` status checks so two workers cannot claim the same step. `Message` has `idempotencyKey @unique` (`${runId}:${stepId}`), so retries after a crash see the existing `SENT` record and do not re-send.
7. **How do you handle failed jobs?**
   - Errors mark `StepExecution.status = FAILED` and re-throw to BullMQ, which retries with exponential backoff up to `STEP_MAX_RETRIES` (default 3). After max retries, `WorkflowRun.status` becomes `FAILED`.
8. **What are the limitations & what would you improve next?**
   - Simulated message/task adapters (next: real SMTP/webhook adapters with provider idempotency keys), no auth/multi-tenancy, no DLQ replay UI, and form-based builder instead of drag-and-drop canvas.

---

## H. Features That Cannot Currently Be Demonstrated Through React

Prioritized by interview impact:

1. **[High] `MessagesPage` does not auto-poll** (`frontend/src/pages/MessagesPage.tsx`): Unlike Dashboard/Runs/RunDetail, you must click **Refresh** manually to see newly sent messages. *(Smallest fix: add a 5s `setInterval` like `RunsPage`.)*
2. **[High] No `simulateFailure` toggle in `WorkflowBuilderPage` (`task` step)**: You cannot configure a failing task from the React UI to demonstrate retries and `FAILED` run status without editing JSON via API. *(Smallest fix: add a "Simulate Failure" checkbox in the `task` step form.)*
3. **[Medium] No Run Status Filter or Retry Button on `RunsPage` / `RunDetailPage`**: The backend supports `?status=` filtering on `GET /api/runs`, but the React table doesn't render filter pills, and there is no "Retry Failed Run" endpoint/button.
4. **[Medium] No Step-Level Editing inside `AIGeneratorPage`**: You can edit Name and Trigger Type there, but must click `Save & Edit in Builder` to modify individual step configs.
5. **[Low] No Redis/BullMQ Queue Inspector or Startup Recovery Log Viewer in UI**: Queue depths and startup recovery logs must be shown in Terminal 3 (`npm run dev:worker`) or `redis-cli`.
