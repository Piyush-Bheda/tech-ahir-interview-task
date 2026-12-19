import { TaskConfig } from '../types/workflow';

export interface TaskExecutionResult {
  taskName: string;
  executedAt: string;
  payload: Record<string, unknown>;
  status: 'completed';
  summary: string;
}

export async function executeTask(
  config: TaskConfig,
  context: Record<string, unknown>
): Promise<TaskExecutionResult> {
  if (config.simulateFailure) {
    throw new Error(`Simulated failure in task "${config.taskName}"`);
  }

  return {
    taskName: config.taskName,
    executedAt: new Date().toISOString(),
    payload: {
      ...(config.payload || {}),
      contextKeys: Object.keys(context),
    },
    status: 'completed',
    summary: `Task "${config.taskName}" executed successfully`,
  };
}
