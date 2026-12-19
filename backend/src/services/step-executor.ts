import { WorkflowStep } from '../types/workflow';
import { evaluateCondition } from './condition-evaluator';
import { executeTask } from './task-executor';
import { calculateWaitSchedule } from './wait-scheduler';
import { messageService } from './message.service';

export interface StepExecutionOutcome {
  status: 'COMPLETED' | 'WAITING';
  output: Record<string, unknown>;
  contextUpdates: Record<string, unknown>;
  nextStepId: string | null;
  delayMs?: number;
  nextRunAt?: Date;
}

export class StepExecutor {
  async execute(params: {
    runId: string;
    step: WorkflowStep;
    context: Record<string, unknown>;
    idempotencyKey: string;
  }): Promise<StepExecutionOutcome> {
    const { runId, step, context, idempotencyKey } = params;

    switch (step.type) {
      case 'condition': {
        const evalResult = evaluateCondition(step.config, context);
        const stepResults =
          (context._stepResults as Record<string, unknown> | undefined) || {};

        let nextStepId: string | null = step.nextStepId ?? null;
        if (step.trueStepId !== undefined || step.falseStepId !== undefined) {
          nextStepId = evalResult.matched
            ? (step.trueStepId ?? step.nextStepId ?? null)
            : (step.falseStepId ?? step.nextStepId ?? null);
        }

        return {
          status: 'COMPLETED',
          output: evalResult as unknown as Record<string, unknown>,
          contextUpdates: {
            lastConditionResult: evalResult.matched,
            _stepResults: {
              ...stepResults,
              [step.id]: evalResult,
            },
          },
          nextStepId,
        };
      }

      case 'branch': {
        let conditionMatched = Boolean(context.lastConditionResult);

        if (step.config.inlineCondition) {
          const inlineRes = evaluateCondition(step.config.inlineCondition, context);
          conditionMatched = inlineRes.matched;
        } else if (step.config.conditionStepId) {
          const stepResults = context._stepResults as
            | Record<string, { matched?: boolean }>
            | undefined;
          const referenced = stepResults?.[step.config.conditionStepId];
          if (referenced && typeof referenced.matched === 'boolean') {
            conditionMatched = referenced.matched;
          }
        }

        const nextStepId = conditionMatched
          ? (step.trueStepId ?? step.nextStepId ?? null)
          : (step.falseStepId ?? step.nextStepId ?? null);

        return {
          status: 'COMPLETED',
          output: {
            branchTaken: conditionMatched ? 'true' : 'false',
            nextStepId,
          },
          contextUpdates: {
            lastBranchTaken: conditionMatched ? 'true' : 'false',
          },
          nextStepId,
        };
      }

      case 'task': {
        const taskResult = await executeTask(step.config, context);
        const stepResults =
          (context._stepResults as Record<string, unknown> | undefined) || {};

        return {
          status: 'COMPLETED',
          output: taskResult as unknown as Record<string, unknown>,
          contextUpdates: {
            lastTaskResult: taskResult,
            _stepResults: {
              ...stepResults,
              [step.id]: taskResult,
            },
          },
          nextStepId: step.nextStepId ?? null,
        };
      }

      case 'wait': {
        const schedule = calculateWaitSchedule(step.config);
        return {
          status: 'WAITING',
          output: {
            duration: step.config.duration,
            unit: step.config.unit,
            delayMs: schedule.delayMs,
            nextRunAt: schedule.nextRunAt.toISOString(),
          },
          contextUpdates: {},
          nextStepId: step.nextStepId ?? null,
          delayMs: schedule.delayMs,
          nextRunAt: schedule.nextRunAt,
        };
      }

      case 'message': {
        const { message, alreadySent } = await messageService.sendIdempotentMessage({
          runId,
          stepId: step.id,
          idempotencyKey,
          config: step.config,
          context,
        });

        return {
          status: 'COMPLETED',
          output: {
            messageId: message.id,
            recipient: message.recipient,
            subject: message.subject,
            status: message.status,
            sentAt: message.sentAt?.toISOString() ?? null,
            alreadySent,
          },
          contextUpdates: {
            lastMessageId: message.id,
          },
          nextStepId: step.nextStepId ?? null,
        };
      }

      default: {
        throw new Error(`Unsupported step type: ${(step as WorkflowStep).type}`);
      }
    }
  }
}

export const stepExecutor = new StepExecutor();
