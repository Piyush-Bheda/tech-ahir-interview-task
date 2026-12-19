# FlowEngine — Project Explanation & Engineering Decisions

## 2-Minute Spoken Explanation

> "FlowEngine is a fault-tolerant workflow automation engine I built using React, TypeScript, Node.js/Express, PostgreSQL with Prisma, and Redis with BullMQ. It allows users to create multi-step automations combining triggers (`manual`, `new_order`), conditions, conditional branches, tasks, non-blocking waits, and idempotent messages—either through a visual builder or an AI natural-language generator.
>
> The main engineering challenge I focused on was **reliability across crashes and retries**. Instead of executing workflows inside HTTP request handlers or blocking worker threads with `setTimeout`, the Express API persists a `WorkflowRun` in PostgreSQL and enqueues the first step onto a BullMQ queue. Background workers process one step at a time, persisting `StepExecution` records and `executionContext` back to PostgreSQL after every step.
>
> For `wait` steps, the worker persists a `nextRunAt` timestamp in PostgreSQL, schedules a delayed BullMQ job, and immediately frees itself. If the worker crashes during a wait or mid-workflow, `RecoveryService` queries PostgreSQL on startup—not Redis—to find incomplete or due waiting runs, skips already-completed steps, and resumes execution. Finally, `StepExecution` uses a unique `(runId, stepId)` constraint for atomic worker claiming, and `Message` uses a unique `idempotencyKey` (`runId:stepId`) so retries never send duplicate messages."

---

## Architecture Overview

```
React Dashboard (http://localhost:5173)
  │  REST/JSON (Axios)
  ▼
Express REST API (backend/src/server.ts, port 3001)
  │  1. Validates DAG (Zod + DFS cycle check)
  │  2. Persists WorkflowRun in PostgreSQL (Prisma)
  │  3. Enqueues step job to BullMQ (Redis)
  ▼
BullMQ Queue ("workflow-steps", Redis port 6379)
  │  Dispatches immediate & delayed jobs
  ▼
Background Worker (backend/src/worker.ts)
  ├─ Startup: RecoveryService scans PostgreSQL for PENDING/RUNNING/WAITING runs
  └─ Runtime: WorkflowEngine atomically claims StepExecution -> StepExecutor -> advances run
```

---

## Key Engineering Decisions

1. **PostgreSQL as Source of Truth (Over Redis-Only State)**
   - **Decision**: Persist `WorkflowRun.status`, `currentStepId`, `executionContext`, `nextRunAt`, and every `StepExecution` in PostgreSQL.
   - **Why**: Redis is optimized for fast job dispatch, not durable relational queries or audit trails. If Redis is flushed or a job is lost between DB commit and enqueue, `RecoveryService` reconstructs the exact next step from PostgreSQL.

2. **Non-Blocking Delayed Jobs for `wait` Steps**
   - **Decision**: Calculate `nextRunAt = now + delayMs`, save it to PostgreSQL, and call `queue.enqueueDelayedStep(..., delayMs)`.
   - **Why**: `setTimeout`/`sleep` loses timers on restart and exhausts worker concurrency. BullMQ delayed jobs consume zero worker threads while waiting.

3. **Atomic Step Claiming & Idempotency Keys**
   - **Decision**: Enforce `@@unique([runId, stepId])` on `StepExecution` and `idempotencyKey @unique` on `Message`. Use `create` (catching Prisma `P2002`) and conditional `updateMany` (`where: { id, status: expectedStatus }`).
   - **Why**: Prevents two competing workers from executing the same step concurrently and prevents duplicate simulated message rows on retry.

4. **Schema + Graph Validation Before Persistence or Execution**
   - **Decision**: Validate every workflow (including AI-generated drafts) with `validateWorkflowDefinitionGraph()` (Zod discriminated union + reference checks + DFS cycle detection).
   - **Why**: Guarantees the engine never executes malformed or cyclic graphs.

5. **AI Integration with Deterministic Fallback**
   - **Decision**: `AIWorkflowService` calls an OpenAI-compatible `/chat/completions` endpoint when `AI_API_KEY` is configured, and falls back to `deterministicGenerate()` when unset or on error.
   - **Why**: Keeps the core workflow engine and demo 100% functional without requiring an external paid API key.

---

## Technical Trade-Offs (Honest Assessment)

| Area | Current Prototype Choice | Production Trade-Off / Next Step |
|---|---|---|
| **Message Delivery** | Simulated DB-backed `MessageService` | Atomic DB transactions alone do not guarantee exactly-once delivery with external SMTP/SendGrid APIs; production requires passing `idempotencyKey` to the provider or running an outbox reconciliation job. |
| **Long-Duration Waits** | Every `wait` schedules a BullMQ delayed job in Redis | At 50,000+ multi-day waits, keeping them in PostgreSQL only and promoting due runs to Redis via a 5-minute lookahead poller avoids Redis memory bloat. |
| **Queue Topology** | Single `workflow-steps` BullMQ queue | At high scale, partition queues by tenant/priority and add a Dead-Letter Queue (DLQ) for exhausted retries. |
| **Auth & Tenancy** | Open endpoints, single tenant | Production requires JWT/API-key auth, RBAC, and `tenantId` row-level isolation. |
