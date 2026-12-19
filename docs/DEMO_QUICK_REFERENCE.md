# FlowEngine — Live Demo Quick Reference

## 1. Startup Commands

```bash
# 1. Start PostgreSQL & Redis
docker compose up -d

# 2. Migrate & Seed (first time)
npm run prisma:generate
npm --prefix backend run prisma:migrate:deploy
npm run prisma:seed

# 3. Start API, Worker, Frontend (3 separate terminals)
npm run dev:api
npm run dev:worker
npm run dev:frontend
```

## 2. Important URLs

- **Frontend Dashboard**: `http://localhost:5173`
- **API Base URL**: `http://localhost:3001/api`
- **Health Check**: `http://localhost:3001/api/health`
- **Seeded High-Value Workflow ID**: `11111111-1111-4111-8111-111111111111` (1-day wait)
- **Seeded Manual Workflow ID**: `22222222-2222-4222-8222-222222222222` (5-second wait)

## 3. Create 60-Second Demo Workflow (Copy-Paste)

```bash
curl -X POST http://localhost:3001/api/workflows ^
  -H "Content-Type: application/json" ^
  -d "{\"name\":\"Demo High-Value Order Follow-up\",\"description\":\"Wait 60s if amount > 500\",\"triggerType\":\"new_order\",\"status\":\"ACTIVE\",\"definition\":{\"startStepId\":\"step_check_amount\",\"steps\":[{\"id\":\"step_check_amount\",\"name\":\"Check Amount > $500\",\"type\":\"condition\",\"config\":{\"field\":\"amount\",\"operator\":\"greater_than\",\"value\":500},\"nextStepId\":\"step_branch_vip\"},{\"id\":\"step_branch_vip\",\"name\":\"VIP Branch\",\"type\":\"branch\",\"config\":{\"conditionStepId\":\"step_check_amount\"},\"trueStepId\":\"step_wait_60s\",\"falseStepId\":null},{\"id\":\"step_wait_60s\",\"name\":\"Wait 60 Seconds\",\"type\":\"wait\",\"config\":{\"duration\":60,\"unit\":\"seconds\"},\"nextStepId\":\"step_send_followup\"},{\"id\":\"step_send_followup\",\"name\":\"Send Follow-up\",\"type\":\"message\",\"config\":{\"recipient\":\"{{customerEmail}}\",\"subject\":\"Order #{{orderId}} Follow-up\",\"content\":\"Hi {{customerName}}, thanks for your ${{amount}} order!\"},\"nextStepId\":null}]}}"
```

## 4. Trigger Payloads

**Demo 1 — High-Value Order (True Path -> WAITING 60s -> Message -> COMPLETED)**
```json
{
  "orderId": "ORD-1001",
  "amount": 750,
  "customerName": "Rahul",
  "customerEmail": "rahul@example.com"
}
```

**Demo 2 — Low-Value Order (False Path -> Immediate COMPLETED, 0 Messages)**
```json
{
  "orderId": "ORD-1002",
  "amount": 200,
  "customerName": "Amit",
  "customerEmail": "amit@example.com"
}
```

## 5. Postman Testing Sequence

1. Import `docs/FlowEngine.postman_collection.json`.
2. `Health & Monitoring` -> **Health Check** (`200 OK`, `database: connected`).
3. `Workflow Management` -> **Create Workflow (Demo 60s Wait)** (`201 Created`, auto-sets `{{workflowId}}`).
4. `Workflow Execution` -> **Trigger Workflow (High-Value Order $750)** (`202 Accepted`, auto-sets `{{runId}}`).
5. `Workflow Execution` -> **Get Workflow Run Details** (`status: WAITING`, `currentStepId: step_wait_60s`).
6. *(Wait 60s or run Restart Recovery below)* -> **Get Workflow Run Details** (`status: COMPLETED`).
7. `Health & Monitoring` -> **Message Delivery Logs** (1 `SENT` message to `rahul@example.com`).
8. `Workflow Execution` -> **Trigger Workflow (Low-Value Order $200)** -> **Get Workflow Run Details** (`status: COMPLETED`, `messages: []`).
9. `AI Workflow Generation` -> **Generate Workflow from Natural Language** (`200 OK`).

## 6. Restart Recovery Commands

1. Trigger High-Value Order (`ORD-1001`).
2. Confirm `status: WAITING` in UI or `GET /api/runs/{{runId}}`.
3. Kill worker: `Ctrl+C` in worker terminal.
4. Wait 60s until `nextRunAt` passes.
5. Restart worker:
   ```bash
   npm run dev:worker
   ```
6. **Expected Worker Log**: `Startup recovery complete: { scannedRuns: 1, resumedPendingOrRunning: 0, resumedWaitingDue: 1, rescheduledWaitingFuture: 0 }`
7. **Expected Final State**: `WorkflowRun.status = COMPLETED`, 1 `Message` row (`status = SENT`).

## 7. Quick DB Verification Queries

```bash
docker exec -it workflow-engine-postgres psql -U postgres -d workflow_engine
```
```sql
SELECT id, status, "currentStepId", "nextRunAt" FROM "WorkflowRun" ORDER BY "createdAt" DESC LIMIT 5;
SELECT "stepId", status, attempts, "idempotencyKey" FROM "StepExecution" ORDER BY "createdAt" DESC LIMIT 10;
SELECT "idempotencyKey", recipient, status, "sentAt" FROM "Message" ORDER BY "createdAt" DESC LIMIT 10;
SELECT "idempotencyKey", COUNT(*) FROM "Message" GROUP BY "idempotencyKey" HAVING COUNT(*) > 1;
```
