export type TriggerType = 'manual' | 'new_order';
export type WorkflowStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE';
export type RunStatus = 'PENDING' | 'RUNNING' | 'WAITING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type StepStatus = 'PENDING' | 'RUNNING' | 'WAITING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
export type ConditionOperator = 'greater_than' | 'less_than' | 'equal_to' | 'not_equal_to' | 'contains';
export type WaitUnit = 'seconds' | 'minutes' | 'hours' | 'days';
export type StepType = 'condition' | 'task' | 'wait' | 'branch' | 'message';

export interface WorkflowStep {
  id: string;
  name: string;
  type: StepType;
  config: Record<string, unknown>;
  nextStepId?: string | null;
  trueStepId?: string | null;
  falseStepId?: string | null;
}

export interface WorkflowDefinition {
  startStepId: string;
  steps: WorkflowStep[];
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  triggerType: TriggerType;
  status: WorkflowStatus;
  definition: WorkflowDefinition;
  createdAt: string;
  updatedAt: string;
  totalRuns?: number;
  lastRun?: {
    id: string;
    status: RunStatus;
    createdAt: string;
    completedAt: string | null;
  } | null;
}

export interface StepExecution {
  id: string;
  runId: string;
  stepId: string;
  stepType: string;
  status: StepStatus;
  input: Record<string, unknown> | null;
  output: Record<string, unknown> | null;
  idempotencyKey: string;
  attempts: number;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface MessageLog {
  id: string;
  runId: string;
  stepId: string;
  idempotencyKey: string;
  recipient: string;
  subject: string;
  content: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  sentAt: string | null;
  createdAt: string;
  run?: {
    id: string;
    workflowId: string;
    status: RunStatus;
    workflow?: { name: string };
  };
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  status: RunStatus;
  currentStepId: string | null;
  triggerPayload: Record<string, unknown>;
  executionContext: Record<string, unknown>;
  nextRunAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  createdAt: string;
  workflow?: {
    id: string;
    name: string;
    triggerType: TriggerType;
    definition?: WorkflowDefinition;
  };
  stepExecutions?: StepExecution[];
  messages?: MessageLog[];
  _count?: {
    stepExecutions: number;
    messages: number;
  };
}

export interface DashboardStats {
  totalWorkflows: number;
  activeWorkflows: number;
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  waitingExecutions: number;
  runningExecutions: number;
  totalMessages: number;
  recentRuns: WorkflowRun[];
}
