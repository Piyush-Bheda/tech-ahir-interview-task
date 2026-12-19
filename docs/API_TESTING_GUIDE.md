# FlowEngine API Testing Guide

This guide is verified against the actual FlowEngine backend implementation (`backend/src/app.ts`, `backend/src/routes/*.ts`, `backend/src/utils/workflow-validator.ts`, `backend/prisma/schema.prisma`, and `backend/src/services/*.ts`).

- **Base URL**: `http://localhost:3001/api` (configured via `PORT=3001` in `.env`)
- **Content-Type**: `application/json` (required for all `POST`, `PUT`, and `PATCH` requests with a body)
- **CORS Origin**: `http://localhost:5173` (configured via `CORS_ORIGIN`)

---

## 1. API Endpoint Reference

### Health & Monitoring

#### 1.1 Health Check
- **Method**: `GET`
- **URL**: `{{baseUrl}}/health` (`http://localhost:3001/api/health`)
- **Purpose**: Verify API server is up and PostgreSQL connectivity is healthy.
- **Required Headers**: None
- **Request Body**: None
- **Expected Successful Response (`200 OK`)**:
```json
{
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-11-26T06:20:00.000Z"
}
```
- **Error Response (`503 Service Unavailable`)**:
```json
{
  "status": "degraded",
  "database": "disconnected"
}
```

---

### A. Workflow Management

#### A.1 Create Workflow
- **Method**: `POST`
- **URL**: `{{baseUrl}}/workflows`
- **Purpose**: Create and validate a new workflow definition.
- **Required Headers**: `Content-Type: application/json`
- **Validation Rules** (`createWorkflowSchema` & `validateWorkflowDefinitionGraph` in `backend/src/utils/workflow-validator.ts`):
  - `name`: required non-empty string, max 200 characters.
  - `description`: optional string, max 2000 characters (defaults to `""`).
  - `triggerType`: required enum: `"manual"` | `"new_order"`.
  - `status`: optional enum: `"DRAFT"` | `"ACTIVE"` | `"INACTIVE"` (defaults to `"DRAFT"`).
  - `definition`: required object `{ startStepId: string, steps: WorkflowStep[] }` with at least 1 step.
  - Allowed `step.type` values: `"condition"`, `"task"`, `"wait"`, `"branch"`, `"message"`.
  - All `step.id` values must be unique; `startStepId` and all `nextStepId` / `trueStepId` / `falseStepId` / `conditionStepId` references must exist in `steps`.
  - Cycles in step transitions are rejected.
  - `branch` steps must specify at least one of `trueStepId`, `falseStepId`, or `nextStepId`.
  - `wait` steps require `duration > 0` and `unit` in `["seconds", "minutes", "hours", "days"]`.
- **Request Body Example**:
```json
{
  "name": "Demo High-Value Order Follow-up",
  "description": "Wait 60 seconds and send VIP follow-up when order amount > $500",
  "triggerType": "new_order",
  "status": "ACTIVE",
  "definition": {
    "startStepId": "step_check_amount",
    "steps": [
      {
        "id": "step_check_amount",
        "name": "Check Order Amount > $500",
        "type": "condition",
        "config": {
          "field": "amount",
          "operator": "greater_than",
          "value": 500
        },
        "nextStepId": "step_branch_vip"
      },
      {
        "id": "step_branch_vip",
        "name": "VIP Order Branch",
        "type": "branch",
        "config": {
          "conditionStepId": "step_check_amount"
        },
        "trueStepId": "step_wait_60s",
        "falseStepId": null
      },
      {
        "id": "step_wait_60s",
        "name": "Wait 60 Seconds",
        "type": "wait",
        "config": {
          "duration": 60,
          "unit": "seconds"
        },
        "nextStepId": "step_send_followup"
      },
      {
        "id": "step_send_followup",
        "name": "Send Customer Follow-up",
        "type": "message",
        "config": {
          "recipient": "{{customerEmail}}",
          "subject": "Thank you for your order #{{orderId}}!",
          "content": "Hi {{customerName}}, thank you for your order of ${{amount}}. Our team is following up to ensure everything is great."
        },
        "nextStepId": null
      }
    ]
  }
}
```
- **Expected Successful Response (`201 Created`)**:
```json
{
  "data": {
    "id": "c7a8e9b0-1234-4567-89ab-0123456789cd",
    "name": "Demo High-Value Order Follow-up",
    "description": "Wait 60 seconds and send VIP follow-up when order amount > $500",
    "triggerType": "new_order",
    "definition": { "...": "..." },
    "status": "ACTIVE",
    "createdAt": "2026-11-26T06:20:00.000Z",
    "updatedAt": "2026-11-26T06:20:00.000Z"
  }
}
```
- **Possible Error Responses**:
  - `400 Bad Request`: `{ "error": "Invalid workflow payload", "details": [...] }` or `{ "error": "Invalid workflow definition", "details": ["Workflow definition contains a cycle"] }`

---

#### A.2 Get All Workflows
- **Method**: `GET`
- **URL**: `{{baseUrl}}/workflows`
- **Purpose**: List all workflows ordered by `createdAt DESC`, including `totalRuns` and `lastRun`.
- **Required Headers**: None
- **Request Body**: None
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "High-Value Order Follow-Up",
      "description": "...",
      "triggerType": "new_order",
      "definition": { "...": "..." },
      "status": "ACTIVE",
      "createdAt": "2026-11-26T06:00:00.000Z",
      "updatedAt": "2026-11-26T06:00:00.000Z",
      "_count": { "runs": 2 },
      "runs": [
        {
          "id": "...",
          "status": "COMPLETED",
          "createdAt": "...",
          "completedAt": "..."
        }
      ],
      "lastRun": { "id": "...", "status": "COMPLETED", "createdAt": "...", "completedAt": "..." },
      "totalRuns": 2
    }
  ]
}
```

---

#### A.3 Get Workflow by ID
- **Method**: `GET`
- **URL**: `{{baseUrl}}/workflows/:id`
- **Purpose**: Fetch a single workflow and its run count.
- **Required Headers**: None
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "High-Value Order Follow-Up",
    "triggerType": "new_order",
    "status": "ACTIVE",
    "definition": { "...": "..." },
    "_count": { "runs": 0 }
  }
}
```
- **Possible Error Responses**:
  - `404 Not Found`: `{ "error": "Workflow \"<id>\" not found" }`

---

#### A.4 Update Workflow
- **Method**: `PUT`
- **URL**: `{{baseUrl}}/workflows/:id`
- **Purpose**: Partially or fully update a workflow (`name`, `description`, `triggerType`, `status`, `definition`).
- **Required Headers**: `Content-Type: application/json`
- **Validation Rules**: Same as Create, but all top-level fields are optional (`updateWorkflowSchema`). If `definition` is provided, full graph validation runs.
- **Request Body Example**:
```json
{
  "name": "Demo High-Value Order Follow-up (Updated)",
  "description": "Updated description"
}
```
- **Expected Successful Response (`200 OK`)**: `{ "data": { ...updatedWorkflow } }`
- **Possible Error Responses**: `400 Bad Request`, `404 Not Found`

---

#### A.5 Activate / Deactivate Workflow
- **Method**: `PATCH`
- **URL**: `{{baseUrl}}/workflows/:id/status`
- **Purpose**: Transition workflow status between `DRAFT`, `ACTIVE`, and `INACTIVE`.
- **Required Headers**: `Content-Type: application/json`
- **Validation Rules**: `status` must be one of `"DRAFT"`, `"ACTIVE"`, `"INACTIVE"`.
- **Request Body Example**:
```json
{
  "status": "INACTIVE"
}
```
- **Expected Successful Response (`200 OK`)**: `{ "data": { "id": "...", "status": "INACTIVE", ... } }`
- **Possible Error Responses**:
  - `400 Bad Request`: `{ "error": "Invalid status \"...\"", "details": [] }`
  - `404 Not Found`: `{ "error": "Workflow \"<id>\" not found" }`

---

#### A.6 Delete Workflow
- **Method**: `DELETE`
- **URL**: `{{baseUrl}}/workflows/:id`
- **Purpose**: Delete a workflow (cascades to its `WorkflowRun`, `StepExecution`, and `Message` records).
- **Required Headers**: None
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": {
    "deleted": true,
    "id": "<workflowId>"
  }
}
```
- **Possible Error Responses**: `404 Not Found`

---

### B. Workflow Execution

#### B.1 Trigger Workflow
- **Method**: `POST`
- **URL**: `{{baseUrl}}/workflows/:id/trigger`
- **Purpose**: Start a new `WorkflowRun` for an **ACTIVE** workflow and enqueue its `startStepId` to BullMQ.
- **Required Headers**: `Content-Type: application/json`
- **Validation Rules**:
  - Workflow must exist (`404` otherwise).
  - Workflow `status` must be `ACTIVE` (`400` otherwise).
  - Request body must be a JSON object (if non-object or empty, defaults to `{}`).
- **Request Body Example**:
```json
{
  "orderId": "ORD-1001",
  "amount": 750,
  "customerName": "Rahul",
  "customerEmail": "rahul@example.com"
}
```
- **Expected Successful Response (`202 Accepted`)**:
```json
{
  "data": {
    "id": "<runId>",
    "workflowId": "<workflowId>",
    "status": "PENDING",
    "currentStepId": "step_check_amount",
    "triggerPayload": {
      "orderId": "ORD-1001",
      "amount": 750,
      "customerName": "Rahul",
      "customerEmail": "rahul@example.com"
    },
    "executionContext": {
      "orderId": "ORD-1001",
      "amount": 750,
      "customerName": "Rahul",
      "customerEmail": "rahul@example.com",
      "_triggerType": "new_order",
      "_isTestRun": false
    },
    "nextRunAt": null,
    "startedAt": null,
    "completedAt": null,
    "error": null,
    "createdAt": "2026-11-26T06:22:00.000Z",
    "updatedAt": "2026-11-26T06:22:00.000Z"
  }
}
```
- **Possible Error Responses**:
  - `400 Bad Request`: `{ "error": "Workflow \"...\" is DRAFT. Activate it before triggering, or use the test endpoint.", "details": [] }`
  - `404 Not Found`

---

#### B.2 Test-Trigger Workflow
- **Method**: `POST`
- **URL**: `{{baseUrl}}/workflows/:id/test`
- **Purpose**: Trigger any workflow regardless of status (`DRAFT`, `INACTIVE`, or `ACTIVE`). Sets `_isTestRun: true` in `executionContext`.
- **Required Headers**: `Content-Type: application/json`
- **Request Body Example**:
```json
{
  "orderId": "ORD-TEST-1",
  "amount": 600,
  "customerName": "Test User",
  "customerEmail": "test@example.com"
}
```
- **Expected Successful Response (`202 Accepted`)**: Same shape as `POST /api/workflows/:id/trigger` with `_isTestRun: true`.
- **Possible Error Responses**: `400 Bad Request`, `404 Not Found`

---

#### B.3 Get All Workflow Runs
- **Method**: `GET`
- **URL**: `{{baseUrl}}/runs`
- **Query Parameters (optional)**:
  - `workflowId`: filter by workflow UUID
  - `status`: filter by `PENDING` | `RUNNING` | `WAITING` | `COMPLETED` | `FAILED` | `CANCELLED`
  - `limit`: integer (default `100`)
- **Purpose**: List workflow execution runs ordered by `createdAt DESC`.
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": [
    {
      "id": "<runId>",
      "workflowId": "<workflowId>",
      "status": "WAITING",
      "currentStepId": "step_wait_60s",
      "nextRunAt": "2026-11-26T06:23:00.000Z",
      "workflow": {
        "id": "<workflowId>",
        "name": "Demo High-Value Order Follow-up",
        "triggerType": "new_order"
      },
      "_count": { "stepExecutions": 3, "messages": 0 }
    }
  ]
}
```

---

#### B.4 Get Workflow Run Details
- **Method**: `GET`
- **URL**: `{{baseUrl}}/runs/:id`
- **Purpose**: Inspect a single run, including its parent `workflow`, ordered `stepExecutions`, and `messages`.
- **Expected Successful Response (`200 OK`)**: `{ "data": { ...run, workflow: {...}, stepExecutions: [...], messages: [...] } }`
- **Possible Error Responses**: `404 Not Found` (`WorkflowRun "<id>" not found`)

---

#### B.5 Get Step Execution History
- **Method**: `GET`
- **URL**: `{{baseUrl}}/runs/:id/steps`
- **Purpose**: Fetch ordered `StepExecution` records for a specific run.
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": [
    {
      "id": "...",
      "runId": "<runId>",
      "stepId": "step_check_amount",
      "stepType": "condition",
      "status": "COMPLETED",
      "input": { "...": "..." },
      "output": {
        "matched": true,
        "field": "amount",
        "operator": "greater_than",
        "actualValue": 750,
        "expectedValue": 500
      },
      "idempotencyKey": "<runId>:step_check_amount",
      "attempts": 1,
      "startedAt": "...",
      "completedAt": "...",
      "error": null
    }
  ]
}
```
- **Possible Error Responses**: `404 Not Found`

---

### C. AI Workflow Generation

#### C.1 Generate Workflow from Natural Language
- **Method**: `POST`
- **URL**: `{{baseUrl}}/ai/generate-workflow`
- **Purpose**: Convert a plain-English description into a validated workflow draft. Uses OpenAI-compatible LLM if `AI_API_KEY` is set, otherwise uses `deterministicGenerate` in `backend/src/services/ai-workflow.service.ts`.
- **Required Headers**: `Content-Type: application/json`
- **Validation Rules**: `prompt` must be a non-empty string (`400` otherwise).
- **Request Body Example**:
```json
{
  "prompt": "When a new order arrives, if the amount is above $500, wait 60 seconds and send a follow-up email."
}
```
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": {
    "name": "Order Follow-Up Automation",
    "description": "When a new order arrives, if the amount is above $500, wait 60 seconds and send a follow-up email.",
    "triggerType": "new_order",
    "definition": {
      "startStepId": "step_condition",
      "steps": [ "..." ]
    },
    "source": "deterministic_fallback"
  }
}
```
- **Possible Error Responses**:
  - `400 Bad Request`: `{ "error": "A non-empty \"prompt\" string is required", "details": [] }`

#### C.2 Validate & Save Generated Workflow (Implementation Note)
- **Missing Dedicated Endpoint**: There is **no** separate `POST /api/ai/validate-workflow` endpoint in the codebase.
  - Validation happens automatically inside `POST /api/ai/generate-workflow` via `validateWorkflowDefinitionGraph()` before returning the draft.
  - To **save** (and re-validate) the generated workflow, send the returned `data` object to **`POST /api/workflows`** (with optional `"status": "ACTIVE"`).

---

### D. Monitoring

#### D.1 Dashboard Statistics
- **Method**: `GET`
- **URL**: `{{baseUrl}}/dashboard/stats`
- **Purpose**: Return aggregate workflow, execution, and message counts plus the 10 most recent runs.
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": {
    "totalWorkflows": 2,
    "activeWorkflows": 2,
    "totalExecutions": 5,
    "successfulExecutions": 4,
    "failedExecutions": 0,
    "waitingExecutions": 1,
    "runningExecutions": 0,
    "totalMessages": 3,
    "recentRuns": [ "..." ]
  }
}
```

#### D.2 Message Delivery Logs
- **Method**: `GET`
- **URL**: `{{baseUrl}}/messages`
- **Query Parameters (optional)**: `limit` (integer, default `100`)
- **Purpose**: List recorded `Message` deliveries ordered by `createdAt DESC`, including run/workflow summary.
- **Expected Successful Response (`200 OK`)**:
```json
{
  "data": [
    {
      "id": "...",
      "runId": "<runId>",
      "stepId": "step_send_followup",
      "idempotencyKey": "<runId>:step_send_followup",
      "recipient": "rahul@example.com",
      "subject": "Thank you for your order #ORD-1001!",
      "content": "Hi Rahul, thank you for your order of $750...",
      "status": "SENT",
      "sentAt": "2026-11-26T06:23:00.000Z",
      "createdAt": "2026-11-26T06:23:00.000Z"
    }
  ]
}
```

---

## 2. Three Core Demo Workflows

### Demo 1: High-Value Order Follow-up (Happy Path)
1. **Create** the workflow using the `POST /api/workflows` payload in **A.1** above (60-second wait so it is observable live during an interview).
2. **Trigger** with:
   ```json
   {
     "orderId": "ORD-1001",
     "amount": 750,
     "customerName": "Rahul",
     "customerEmail": "rahul@example.com"
   }
   ```
3. **Expected Flow**:
   - `POST /api/workflows/:id/trigger` returns `202` with `status: "PENDING"`.
   - Worker processes `step_check_amount` (`matched: true`) -> `step_branch_vip` (`branchTaken: "true"`, `nextStepId: "step_wait_60s"`) -> `step_wait_60s`.
   - `WorkflowRun.status` becomes `"WAITING"`, `nextRunAt` is set to `now + 60s`, and BullMQ schedules a delayed job.
   - After 60 seconds, worker resumes `step_wait_60s`, marks it `COMPLETED`, and executes `step_send_followup`.
   - `Message` row is created with `status: "SENT"` and `idempotencyKey: "<runId>:step_send_followup"`.
   - `WorkflowRun.status` becomes `"COMPLETED"`.

### Demo 2: Low-Value Order (False Branch)
1. **Trigger** the same workflow with:
   ```json
   {
     "orderId": "ORD-1002",
     "amount": 200,
     "customerName": "Amit",
     "customerEmail": "amit@example.com"
   }
   ```
2. **Expected Flow**:
   - `step_check_amount` evaluates `200 > 500` -> `matched: false`.
   - `step_branch_vip` takes `falseStepId: null`.
   - Because `nextStepId` is `null`, `WorkflowEngine.advanceRun` immediately marks `WorkflowRun.status` as `"COMPLETED"` with `currentStepId: null`.
   - **Zero** `Message` rows are created for this run.

### Demo 3: Restart Recovery (Fault Tolerance)
1. **Trigger** the Demo 1 workflow with the high-value payload (`ORD-1001`, `amount: 750`).
2. **Verify `WAITING` state**: Poll `GET /api/runs/:runId` — confirm `"status": "WAITING"` and `"nextRunAt"` ~60s in the future.
3. **Stop the worker** (press `Ctrl+C` in the worker terminal; optionally also restart the API server).
4. **Wait** until `nextRunAt` passes (60+ seconds).
5. **Restart the worker**:
   ```bash
   npm run dev:worker
   ```
6. **Expected Recovery**:
   - On startup, `RecoveryService.recoverIncompleteRuns()` logs `resumedWaitingDue: 1`.
   - Worker executes `step_wait_60s` (`resumedFromWait: true`) -> `step_send_followup`.
   - `GET /api/runs/:runId` shows `"status": "COMPLETED"`.
   - `GET /api/messages` shows **exactly 1** message for `<runId>`.

---

## 3. Additional Testing Scenarios (Automated vs. Manual)

| # | Scenario | Mode | How to Test | Expected DB / API Outcome |
|---|----------|------|-------------|---------------------------|
| 1 | Multiple workflows running simultaneously | **Automated** (Test #6) & **Manual** | Trigger 2+ different active workflows in parallel via Postman Runner or `Promise.all` curl/fetch. | Each run has isolated `executionContext` and `StepExecution` rows; all reach `COMPLETED`. |
| 2 | Multiple orders triggering same workflow | **Manual** | Send 5 `POST /api/workflows/:id/trigger` requests with distinct `orderId`s (`ORD-1`..`ORD-5`). | 5 distinct `WorkflowRun` rows, 5 distinct `Message` rows with unique `idempotencyKey`s. |
| 3 | Invalid workflow definitions | **Automated** (Test #11) & **Manual** | `POST /api/workflows` with `"type": "unknown"`, broken `nextStepId`, or a 2-step cycle. | `400 Bad Request` with `"error": "Invalid workflow definition"` and `details` array; nothing saved in DB. |
| 4 | Missing required trigger data | **Manual** | Trigger Demo 1 with `{}` (no `amount`, `customerEmail`, `customerName`). | `condition` evaluates `undefined > 500` -> `false` (graceful, no crash). If a `message` step runs with missing `{{customerEmail}}`, `MessageService` falls back to `"customer@example.com"`. |
| 5 | Condition operator edge cases | **Automated** (Tests #2, #3) & **Manual** | Test `equal_to` (`amount: 500`), `not_equal_to`, `less_than`, `contains` (case-insensitive substring or array), and dot-notation (`order.amount`). | `StepExecution.output.matched` accurately reflects operator semantics. |
| 6 | Failed task execution | **Automated** (Test #12) & **Manual** | Create a `task` step with `"config": { "taskName": "fail_test", "simulateFailure": true }` and trigger it. | `StepExecution.status = "FAILED"`, `error` populated. |
| 7 | Retry behavior | **Automated** (Test #12) & **Manual** | Observe worker logs for the failing task above (`STEP_MAX_RETRIES=3` in `.env`). | BullMQ retries 3 times with exponential backoff (1s, 2s, 4s). On attempt 3, `WorkflowRun.status` becomes `"FAILED"`. |
| 8 | Worker shutdown during execution | **Manual** | Stop worker with `Ctrl+C` while a run is `PENDING`/`RUNNING`, then restart `npm run dev:worker`. | `RecoveryService` resets stale `RUNNING` `StepExecution` to `PENDING` and re-enqueues `currentStepId`. |
| 9 | Server restart during `WAITING` | **Automated** (Test #8) & **Manual** | Demo 3 above (stop worker during `WAITING`, restart before or after `nextRunAt`). | If before `nextRunAt`, re-scheduled for remaining `delayMs`; if after, executed immediately. |
| 10 | Server restart after a completed step | **Automated** (Test #7) | `StepExecution` is `COMPLETED`, `WorkflowRun` still points to that `stepId` in `RUNNING`. | `WorkflowEngine.claimStep` returns `ALREADY_COMPLETED` and advances to `nextStepId` without re-running. |
| 11 | Duplicate job delivery | **Automated** (Test #9) & **Manual** | Enqueue same `runId`+`stepId` job twice. | BullMQ deduplicates by `jobId` (`${runId}__${stepId}`); DB `claimStep` skips `COMPLETED`/`RUNNING`. |
| 12 | Two workers claiming same step | **Automated** (Test #10) | Run two `worker` processes (`npm run dev:worker` in 2 terminals) and trigger concurrent runs. | Only 1 worker succeeds `stepExecution.create` (other hits `P2002` or `updateMany` `count === 0` -> `SKIPPED`). |
| 13 | Duplicate message prevention | **Automated** (Test #9) | `Message` exists as `SENT` for `idempotencyKey = "${runId}:${stepId}"`, step is retried. | `MessageService` returns `{ alreadySent: true }`; only 1 `Message` row exists in PostgreSQL. |

---

## 4. PostgreSQL Verification Queries

Connect via `docker exec -it workflow-engine-postgres psql -U postgres -d workflow_engine` (note: Prisma uses PascalCase quoted table names and camelCase quoted columns):

```sql
-- 1. Inspect workflow definitions
SELECT id, name, "triggerType", status, "createdAt"
FROM "Workflow"
ORDER BY "createdAt" DESC;

-- 2. Inspect workflow runs and current execution step
SELECT r.id, w.name AS workflow_name, r.status, r."currentStepId", r."nextRunAt", r."startedAt", r."completedAt", r.error
FROM "WorkflowRun" r
JOIN "Workflow" w ON w.id = r."workflowId"
ORDER BY r."createdAt" DESC
LIMIT 20;

-- 3. Inspect step execution history for a specific run
SELECT "stepId", "stepType", status, attempts, "idempotencyKey", output, error, "startedAt", "completedAt"
FROM "StepExecution"
WHERE "runId" = '<RUN_ID>'
ORDER BY "createdAt" ASC;

-- 4. Inspect scheduled wait timestamps (runs currently waiting)
SELECT id, "workflowId", "currentStepId", "nextRunAt", ("nextRunAt" - NOW()) AS remaining
FROM "WorkflowRun"
WHERE status = 'WAITING'
ORDER BY "nextRunAt" ASC;

-- 5. Inspect message records
SELECT id, "runId", "stepId", "idempotencyKey", recipient, subject, status, "sentAt"
FROM "Message"
ORDER BY "createdAt" DESC
LIMIT 20;

-- 6. Duplicate message detection (should ALWAYS return 0 rows)
SELECT "idempotencyKey", COUNT(*) AS count
FROM "Message"
GROUP BY "idempotencyKey"
HAVING COUNT(*) > 1;

-- 7. Inspect failed runs and their failed steps
SELECT r.id AS run_id, r.error AS run_error, s."stepId", s.attempts, s.error AS step_error
FROM "WorkflowRun" r
LEFT JOIN "StepExecution" s ON s."runId" = r.id AND s.status = 'FAILED'
WHERE r.status = 'FAILED'
ORDER BY r."updatedAt" DESC;
```

---

## 5. Redis and BullMQ Monitoring

Queue configuration in `backend/src/services/queue.service.ts`:
- **Queue Name**: `workflow-steps`
- **BullMQ Key Prefix**: `bull:workflow-steps:*` (BullMQ default prefix `bull` + queue name `workflow-steps`)
- **Job ID format**: `${runId}__${stepId}` (or `${runId}__${stepId}__resume` for delayed wait resumption)

Run via `docker exec -it workflow-engine-redis redis-cli` (or local `redis-cli`):

```bash
# 1. Check Redis connectivity
PING

# 2. List all BullMQ keys for workflow-steps
KEYS "bull:workflow-steps:*"

# 3. Check queue counts:
# Waiting jobs (LIST)
LLEN "bull:workflow-steps:wait"
LRANGE "bull:workflow-steps:wait" 0 -1

# Active jobs (LIST)
LLEN "bull:workflow-steps:active"
LRANGE "bull:workflow-steps:active" 0 -1

# Delayed jobs (ZSET - score is epoch ms when due)
ZCARD "bull:workflow-steps:delayed"
ZRANGE "bull:workflow-steps:delayed" 0 -1 WITHSCORES

# Failed jobs (ZSET)
ZCARD "bull:workflow-steps:failed"
ZRANGE "bull:workflow-steps:failed" 0 -1 WITHSCORES

# Completed jobs (ZSET)
ZCARD "bull:workflow-steps:completed"
ZRANGE "bull:workflow-steps:completed" 0 -1 WITHSCORES

# Inspect a specific job hash (replace <JOB_ID> e.g. <runId>__<stepId>)
HGETALL "bull:workflow-steps:<JOB_ID>"
```
