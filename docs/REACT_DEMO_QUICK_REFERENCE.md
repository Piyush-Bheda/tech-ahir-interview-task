# FlowEngine — React Live Demo Quick Reference

## 1. Startup (4 Terminals)
```bash
# Terminal 1: Infra + DB (if not already running)
docker compose up -d --wait
npm run prisma:generate
npm --prefix backend run prisma:migrate:deploy
npm run prisma:seed

# Terminal 2: API (http://localhost:3001)
npm run dev:api

# Terminal 3: Worker (BullMQ + Recovery)
npm run dev:worker

# Terminal 4: React UI (http://localhost:5173)
npm run dev:frontend
```
Open **`http://localhost:5173`** in Chrome.

## 2. Exact React Navigation Sequence
1. **`/` (Dashboard)** → Show 6 live metric cards & Recent Runs.
2. **`/workflows/new` (Workflow Builder)** → Create `Demo High-Value Order Follow-up` (`new_order`, `condition: amount > 500`, `branch`, `wait: 60 seconds`, `message`), set Start Step, click **Save & Activate**.
3. **`/workflows`** → Click **Run** → paste **High-Value ($750)** → click **Trigger Active**.
4. **`/runs/:id`** → Show **`WAITING`** + `nextRunAt` -> wait 60s (or do Crash Recovery) -> show **`COMPLETED`**.
5. **`/workflows`** → Click **Run** → paste **Low-Value ($200)** → click **Trigger Active** → show immediate **`COMPLETED`** (wait & message skipped).
6. **`/messages`** → Click **Refresh** → show **1** `SENT` message (Rahul only, with `idempotencyKey`).
7. **`/ai-generator`** → Click **Generate Workflow** → show validated preview.

## 3. Copy-Paste Trigger Payloads
**High-Value Order (True Path → Wait 60s → Message)**
```json
{
  "orderId": "ORD-1001",
  "amount": 750,
  "customerName": "Rahul",
  "customerEmail": "rahul@example.com"
}
```
**Low-Value Order (False Path → Immediate Complete, 0 Messages)**
```json
{
  "orderId": "ORD-1002",
  "amount": 200,
  "customerName": "Amit",
  "customerEmail": "amit@example.com"
}
```

## 4. Crash & Restart Recovery (30-Second Demo)
1. Trigger `$750` order → confirm **`WAITING`** on `/runs/:id`.
2. In **Terminal 3 (Worker)**: press **`Ctrl+C`**.
3. Wait until `nextRunAt` passes (60s).
4. Restart worker: `npm run dev:worker` → point out `resumedWaitingDue: 1`.
5. Check `/runs/:id` (**`COMPLETED`**) and `/messages` (**Refresh** → **1** message).

## 5. Supporting SQL Check (Optional)
```bash
docker exec -it workflow-engine-postgres psql -U postgres -d workflow_engine
```
```sql
SELECT id, status, "currentStepId", "nextRunAt" FROM "WorkflowRun" ORDER BY "createdAt" DESC LIMIT 5;
SELECT "idempotencyKey", COUNT(*) FROM "Message" GROUP BY "idempotencyKey" HAVING COUNT(*) > 1;
```
