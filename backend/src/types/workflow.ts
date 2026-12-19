export type TriggerType = 'manual' | 'new_order';

export type ConditionOperator =
  | 'greater_than'
  | 'less_than'
  | 'equal_to'
  | 'not_equal_to'
  | 'contains';

export type WaitUnit = 'seconds' | 'minutes' | 'hours' | 'days';

export type StepType = 'condition' | 'task' | 'wait' | 'branch' | 'message';

export interface ConditionConfig {
  field: string;
  operator: ConditionOperator;
  value: string | number | boolean;
}

export interface TaskConfig {
  taskName: string;
  payload?: Record<string, unknown>;
  simulateFailure?: boolean;
}

export interface WaitConfig {
  duration: number;
  unit: WaitUnit;
}

export interface BranchConfig {
  conditionStepId?: string;
  inlineCondition?: ConditionConfig;
}

export interface MessageConfig {
  recipient: string;
  subject: string;
  content: string;
}

export interface BaseStep {
  id: string;
  name: string;
  type: StepType;
  nextStepId?: string | null;
}

export interface ConditionStep extends BaseStep {
  type: 'condition';
  config: ConditionConfig;
  trueStepId?: string | null;
  falseStepId?: string | null;
}

export interface TaskStep extends BaseStep {
  type: 'task';
  config: TaskConfig;
}

export interface WaitStep extends BaseStep {
  type: 'wait';
  config: WaitConfig;
}

export interface BranchStep extends BaseStep {
  type: 'branch';
  config: BranchConfig;
  trueStepId?: string | null;
  falseStepId?: string | null;
}

export interface MessageStep extends BaseStep {
  type: 'message';
  config: MessageConfig;
}

export type WorkflowStep =
  | ConditionStep
  | TaskStep
  | WaitStep
  | BranchStep
  | MessageStep;

export interface WorkflowDefinition {
  startStepId: string;
  steps: WorkflowStep[];
}

export interface StepJobPayload {
  runId: string;
  stepId: string;
  resumedFromWait?: boolean;
}
