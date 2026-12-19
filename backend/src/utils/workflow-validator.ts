import { z } from 'zod';
import { WorkflowDefinition, WorkflowStep } from '../types/workflow';

export const triggerTypeSchema = z.enum(['manual', 'new_order']);

export const conditionOperatorSchema = z.enum([
  'greater_than',
  'less_than',
  'equal_to',
  'not_equal_to',
  'contains',
]);

export const waitUnitSchema = z.enum(['seconds', 'minutes', 'hours', 'days']);

export const conditionConfigSchema = z.object({
  field: z.string().min(1, 'Condition field is required'),
  operator: conditionOperatorSchema,
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export const taskConfigSchema = z.object({
  taskName: z.string().min(1, 'Task name is required'),
  payload: z.record(z.unknown()).optional(),
  simulateFailure: z.boolean().optional(),
});

export const waitConfigSchema = z.object({
  duration: z.number().positive('Wait duration must be greater than 0'),
  unit: waitUnitSchema,
});

export const branchConfigSchema = z.object({
  conditionStepId: z.string().min(1).optional(),
  inlineCondition: conditionConfigSchema.optional(),
});

export const messageConfigSchema = z.object({
  recipient: z.string().min(1, 'Recipient is required'),
  subject: z.string().min(1, 'Subject is required'),
  content: z.string().min(1, 'Content is required'),
});

const baseStepFields = {
  id: z.string().min(1, 'Step id is required'),
  name: z.string().min(1, 'Step name is required'),
  nextStepId: z.string().min(1).nullable().optional(),
};

export const conditionStepSchema = z.object({
  ...baseStepFields,
  type: z.literal('condition'),
  config: conditionConfigSchema,
  trueStepId: z.string().min(1).nullable().optional(),
  falseStepId: z.string().min(1).nullable().optional(),
});

export const taskStepSchema = z.object({
  ...baseStepFields,
  type: z.literal('task'),
  config: taskConfigSchema,
});

export const waitStepSchema = z.object({
  ...baseStepFields,
  type: z.literal('wait'),
  config: waitConfigSchema,
});

export const branchStepSchema = z.object({
  ...baseStepFields,
  type: z.literal('branch'),
  config: branchConfigSchema,
  trueStepId: z.string().min(1).nullable().optional(),
  falseStepId: z.string().min(1).nullable().optional(),
});

export const messageStepSchema = z.object({
  ...baseStepFields,
  type: z.literal('message'),
  config: messageConfigSchema,
});

export const workflowStepSchema = z.discriminatedUnion('type', [
  conditionStepSchema,
  taskStepSchema,
  waitStepSchema,
  branchStepSchema,
  messageStepSchema,
]);

export const workflowDefinitionSchema = z.object({
  startStepId: z.string().min(1, 'startStepId is required'),
  steps: z.array(workflowStepSchema).min(1, 'Workflow must have at least one step'),
});

export const createWorkflowSchema = z.object({
  name: z.string().min(1, 'Workflow name is required').max(200),
  description: z.string().max(2000).optional().default(''),
  triggerType: triggerTypeSchema,
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE']).optional().default('DRAFT'),
  definition: workflowDefinitionSchema,
});

export const updateWorkflowSchema = createWorkflowSchema.partial();

export function validateWorkflowDefinitionGraph(
  definition: unknown
): { valid: true; data: WorkflowDefinition } | { valid: false; errors: string[] } {
  const parsed = workflowDefinitionSchema.safeParse(definition);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'definition'}: ${issue.message}`
      ),
    };
  }

  const def = parsed.data as WorkflowDefinition;
  const errors: string[] = [];
  const stepMap = new Map<string, WorkflowStep>();

  for (const step of def.steps) {
    if (stepMap.has(step.id)) {
      errors.push(`Duplicate step id: ${step.id}`);
    }
    stepMap.set(step.id, step);
  }

  if (!stepMap.has(def.startStepId)) {
    errors.push(`startStepId "${def.startStepId}" does not match any step in steps`);
  }

  for (const step of def.steps) {
    if (step.nextStepId && !stepMap.has(step.nextStepId)) {
      errors.push(`Step "${step.id}" references unknown nextStepId "${step.nextStepId}"`);
    }
    if (step.type === 'branch' || step.type === 'condition') {
      if (step.trueStepId && !stepMap.has(step.trueStepId)) {
        errors.push(`Step "${step.id}" references unknown trueStepId "${step.trueStepId}"`);
      }
      if (step.falseStepId && !stepMap.has(step.falseStepId)) {
        errors.push(`Step "${step.id}" references unknown falseStepId "${step.falseStepId}"`);
      }
    }
    if (step.type === 'branch') {
      if (step.config.conditionStepId && !stepMap.has(step.config.conditionStepId)) {
        errors.push(
          `Branch step "${step.id}" references unknown conditionStepId "${step.config.conditionStepId}"`
        );
      }
      if (!step.trueStepId && !step.falseStepId && !step.nextStepId) {
        errors.push(
          `Branch step "${step.id}" must specify at least one of trueStepId, falseStepId, or nextStepId`
        );
      }
    }
  }

  // Detect cycles via DFS
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function getOutgoing(step: WorkflowStep): string[] {
    const targets: string[] = [];
    if (step.nextStepId) targets.push(step.nextStepId);
    if (step.type === 'branch' || step.type === 'condition') {
      if (step.trueStepId) targets.push(step.trueStepId);
      if (step.falseStepId) targets.push(step.falseStepId);
    }
    return targets;
  }

  function hasCycle(stepId: string): boolean {
    if (visiting.has(stepId)) return true;
    if (visited.has(stepId)) return false;

    visiting.add(stepId);
    const step = stepMap.get(stepId);
    if (step) {
      for (const nextId of getOutgoing(step)) {
        if (hasCycle(nextId)) return true;
      }
    }
    visiting.delete(stepId);
    visited.add(stepId);
    return false;
  }

  if (stepMap.has(def.startStepId) && hasCycle(def.startStepId)) {
    errors.push('Workflow definition contains a cycle');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, data: def };
}
