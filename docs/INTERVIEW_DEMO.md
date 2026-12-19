# FlowEngine — Live Interview Demo Script (5–7 Minutes)

---

## Short Project Introduction (30 Seconds)

> "FlowEngine is a fault-tolerant workflow automation engine built with Node.js, TypeScript, Express, PostgreSQL with Prisma, Redis with BullMQ, and React. It lets users chain triggers, conditions, branches, tasks, non-blocking waits, and idempotent messages. The core design priority is durability: PostgreSQL is the source of truth for execution state, so if the API or worker crashes mid-workflow—even during a wait timer or right after sending a message—it recovers cleanly on restart without duplicating side effects."

---

## 2-Minute Technical Architecture Explanation

1. **Decoupled API & Worker**: The Express API (`backend/src/server.ts`) validates workflow graphs with Zod + DFS cycle detection, creates a `WorkflowRun` in PostgreSQL, and enqueues the `startStepId` to BullMQ (`workflow-steps` queue). It returns `202 Accepted` immediately without blocking HTTP threads.
2. **Non-Blocking Waits**: When a `wait` step runs (`wait-scheduler.ts`), we never call `setTimeout` or `sleep`. Instead, we persist `nextRunAt` in `WorkflowRun`, set `StepExecution.status = WAITING`, and schedule a BullMQ delayed job (`delay: delayMs`). The worker thread is freed immediately.
3. **PostgreSQL as Source of Truth & Restart Recovery**: On startup (`backend/src/worker.ts`), `RecoveryService.recoverIncompleteRuns()` queries PostgreSQL for `PENDING`, `RUNNING`, and `WAITING` runs. Expired waits (`nextRunAt <= now`) are re-enqueued immediately; future waits are re-enqueued for `nextRunAt - now`; already-`COMPLETED` steps are skipped and the run advances to `nextStepId`.
4. **Concurrency & Duplicate Prevention**:
   - **Step claiming**: `StepExecution` enforces `@@unique([runId, stepId])` and `idempotencyKey @unique`. Two competing workers cannot execute the same step—only one wins the `create` or atomic `updateMany`.
   - **Message idempotency**: `Message` enforces `idempotencyKey @unique` (`${runId}:${stepId}`). `MessageService.sendIdempotentMessage` checks for `SENT` records and claims `PENDING` atomically before marking `SENT`.

---

## Step-by-Step 5–7 Minute Live Demo Sequence

### Minute 0:00 – 1:00 | Introduce FlowEngine & Show Dashboard
1. Open the React UI at `http://localhost:5173`.
2. Show the **Dashboard** (`Total Workflows`, `Active Workflows`, `Total Executions`, `Successful Runs`, `Failed Runs`, `Messages Sent`).
3. Point out the seeded workflows on the **Workflows** page (`/workflows`).

### Minute 1:00 – 2:30 | Create/Inspect Demo Workflow (60s Wait)
1. Click **New Workflow** (or run `POST /api/workflows` in Postman with the Demo 1 60s-wait payload):
   ```bash
   curl -X POST http://localhost:3001/api/workflows \
     -H "Content-Type: application/json" \
     -d '{
       "name": "Demo High-Value Order Follow-up",
       "description": "If order > $500, wait 60s, send follow-up",
       "triggerType": "new_order",
       "status": "ACTIVE",
       "definition": {
         "startStepId": "step_check_amount",
         "steps": [
           { "id": "step_check_amount", "name": "Check Amount > $500", "type": "condition", "config": { "field": "amount", "operator": "greater_than", "value": 500 }, "nextStepId": "step_branch_vip" },
           { "id": "step_branch_vip", "name": "VIP Branch", "type": "branch", "config": { "conditionStepId": "step_check_amount" }, "trueStepId": "step_wait_60s", "falseStepId": null },
           { "id": "step_wait_60s", "name": "Wait 60 Seconds", "type": "wait", "config": { "duration": 60, "unit": "seconds" }, "nextStepId": "step_send_followup" },
           { "id": "step_send_followup", "name": "Send Follow-up", "type": "message", "config": { "recipient": "{{customerEmail}}", "subject": "Order #{{orderId}} Follow-up", "content": "Hi {{customerName}}, thanks for your ${{amount}} order!" }, "nextStepId": null }
         ]
       }
     }'
   ```
2. Walk through the 5 nodes: Trigger (`new_order`) -> Condition (`amount > 500`) -> Branch (`trueStepId`/`falseStepId`) -> Wait (`60 seconds`) -> Message (`{{customerEmail}}`).

### Minute 2:30 – 4:30 | Trigger High-Value Order + Demonstrate Restart Recovery
1. Trigger with Rahul's $750 order:
   ```bash
   curl -X POST http://localhost:3001/api/workflows/<WORKFLOW_ID>/trigger \
     -H "Content-Type: application/json" \
     -d '{"orderId":"ORD-1001","amount":750,"customerName":"Rahul","customerEmail":"rahul@example.com"}'
   ```
2. Open the Run Detail page (`/runs/<RUN_ID>`) — show `status: WAITING`, `currentStepId: step_wait_60s`, and `nextRunAt`.
3. **Explain persistence**: Point out that PostgreSQL has persisted `executionContext`, `StepExecution` records (`step_check_amount` and `step_branch_vip` are `COMPLETED`), and `nextRunAt`.
4. **Simulate Crash**: In the worker terminal, press `Ctrl+C` to kill the worker!
5. Wait for `nextRunAt` to pass (or explain while waiting ~30–40s).
6. **Restart Worker**:
   ```bash
   npm run dev:worker
   ```
7. Point out the terminal log: `Startup recovery complete: { scannedRuns: 1, resumedPendingOrRunning: 0, resumedWaitingDue: 1, rescheduledWaitingFuture: 0 }`.
8. Refresh **Run Detail** and **Message Logs** (`/messages`) — show `status: COMPLETED` and **1** `SENT` message to `rahul@example.com` with `idempotencyKey: <RUN_ID>:step_send_followup`.

### Minute 4:30 – 5:30 | Trigger Low-Value Order (False Branch) & Explain Duplicate Prevention
1. Trigger with Amit's $200 order:
   ```bash
   curl -X POST http://localhost:3001/api/workflows/<WORKFLOW_ID>/trigger \
     -H "Content-Type: application/json" \
     -d '{"orderId":"ORD-1002","amount":200,"customerName":"Amit","customerEmail":"amit@example.com"}'
   ```
2. Show it immediately reaches `COMPLETED` via `falseStepId: null`, and **no message** is sent to `amit@example.com`.
3. Explain duplicate prevention (`@@unique([runId, stepId])` + `Message.idempotencyKey @unique`).

### Minute 5:30 – 6:30 | Scaling to 50,000 Concurrent Workflows
- **Stateless Horizontal Workers**: Scale `worker.ts` pods horizontally behind partitioned BullMQ queues (`workflow-steps-high`, `workflow-steps-default`) + Redis Cluster.
- **Non-Blocking Waits**: 50,000 waiting runs consume zero worker threads. For multi-day waits at high scale, keep them in PostgreSQL only and promote due runs into Redis via a 5-minute lookahead poller.
- **PostgreSQL Tuning**: PgBouncer connection pooling, partial index on `WorkflowRun(status, nextRunAt) WHERE status IN ('PENDING','RUNNING','WAITING')`, and time-based partitioning on `StepExecution`.
- **Backpressure**: BullMQ rate limiters, per-tenant concurrency caps, and Dead-Letter Queues (DLQ).

---

## Expected Interviewer Questions & Strong Answers

1. **Q: Why not rely on BullMQ/Redis alone for restart recovery?**
   - **A**: Redis is an in-memory queue (even with AOF, it's optimized for transient job dispatch, not relational querying or auditability). By making PostgreSQL the source of truth (`WorkflowRun.currentStepId`, `nextRunAt`, `StepExecution`), we can reconstruct exact state even if Redis is flushed or a job is lost between DB commit and enqueue.

2. **Q: Does your database transaction guarantee exactly-once email delivery in production?**
   - **A**: For our simulated DB-backed adapter, yes—the unique `idempotencyKey` constraint prevents duplicate rows. However, with a real external provider (SendGrid/SES), a DB transaction alone cannot guarantee exactly-once delivery across a network boundary (the process could crash *after* the HTTP 200 from SendGrid and *before* the DB commit). In production, we would pass `idempotencyKey` to the provider's idempotency header or run an outbox/reconciliation job.

3. **Q: How do you prevent two workers from executing the same step at the same time?**
   - **A**: In `WorkflowEngine.claimStep()`, creating a `StepExecution` hits `@@unique([runId, stepId])`—a racing worker catches Prisma `P2002` and skips. For retries or wait resumption, we use conditional `updateMany` with `where: { id, status: expectedStatus }` and check `count === 0`.

4. **Q: What happens if a step fails?**
   - **A**: `StepExecution` is marked `FAILED` with the error message, and the error is re-thrown so BullMQ retries with exponential backoff (up to `STEP_MAX_RETRIES`, default 3). Once attempts are exhausted, `WorkflowRun.status` is marked `FAILED`.

---

## Known Limitations (Disclose Honestly)

1. **Simulated Side Effects**: `Task` and `Message` executors are simulated in PostgreSQL; real SMTP/HTTP webhook adapters are not wired yet.
2. **Single-Region / Single-Queue**: Uses a single BullMQ queue (`workflow-steps`) without tenant partitioning or a dedicated Dead-Letter Queue UI.
3. **Sequential + Branching Builder**: The UI provides a structured form builder rather than a drag-and-drop node canvas.
4. **No Auth/Multi-Tenancy**: Endpoints are open without JWT/RBAC or tenant isolation.
