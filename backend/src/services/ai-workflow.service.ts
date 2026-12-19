import { env } from '../config/env';
import { TriggerType, WaitUnit, WorkflowDefinition, WorkflowStep } from '../types/workflow';
import { validateWorkflowDefinitionGraph } from '../utils/workflow-validator';

export interface GeneratedWorkflowDraft {
  name: string;
  description: string;
  triggerType: TriggerType;
  definition: WorkflowDefinition;
  source: 'llm' | 'deterministic_fallback';
}

const SYSTEM_PROMPT = `You are a workflow automation architect. Convert the user's plain-English automation request into a valid JSON object matching this exact schema:
{
  "name": "Short workflow name",
  "description": "Description of the workflow",
  "triggerType": "manual" | "new_order",
  "definition": {
    "startStepId": "step_1",
    "steps": [
      // Allowed types: "condition", "branch", "task", "wait", "message"
      // condition: { id, name, type: "condition", config: { field, operator: "greater_than"|"less_than"|"equal_to"|"not_equal_to"|"contains", value }, nextStepId }
      // branch: { id, name, type: "branch", config: { conditionStepId }, trueStepId, falseStepId }
      // task: { id, name, type: "task", config: { taskName, payload }, nextStepId }
      // wait: { id, name, type: "wait", config: { duration: number, unit: "seconds"|"minutes"|"hours"|"days" }, nextStepId }
      // message: { id, name, type: "message", config: { recipient, subject, content }, nextStepId }
    ]
  }
}
Return ONLY valid JSON without markdown fences.`;

export class AIWorkflowService {
  async generateFromPrompt(prompt: string): Promise<GeneratedWorkflowDraft> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new Error('Prompt cannot be empty');
    }

    if (env.AI_API_KEY) {
      try {
        const llmDraft = await this.callLLM(trimmed);
        const validation = validateWorkflowDefinitionGraph(llmDraft.definition);
        if (validation.valid) {
          return {
            name: llmDraft.name || 'AI Generated Workflow',
            description: llmDraft.description || trimmed,
            triggerType: llmDraft.triggerType === 'new_order' ? 'new_order' : 'manual',
            definition: validation.data,
            source: 'llm',
          };
        }
        console.warn(
          'LLM generated invalid workflow definition, falling back to deterministic generator:',
          validation.errors
        );
      } catch (err) {
        console.warn('LLM request failed, using deterministic fallback:', err);
      }
    }

    return this.deterministicGenerate(trimmed);
  }

  private async callLLM(prompt: string): Promise<GeneratedWorkflowDraft> {
    const response = await fetch(`${env.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.1,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM API returned ${response.status}: ${await response.text()}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content?.trim() || '';
    const cleaned = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    return JSON.parse(cleaned) as GeneratedWorkflowDraft;
  }

  /**
   * Deterministic natural-language parser & fallback when no AI_API_KEY is configured.
   * Extracts trigger, amount/condition, wait duration, and message steps.
   */
  deterministicGenerate(prompt: string): GeneratedWorkflowDraft {
    const lower = prompt.toLowerCase();

    const triggerType: TriggerType =
      lower.includes('order') || lower.includes('purchase') ? 'new_order' : 'manual';

    const steps: WorkflowStep[] = [];

    // Detect numeric threshold (e.g. "over $500", "above 500", "less than 100")
    const amountMatch = lower.match(
      /(?:over|above|greater than|more than|>|under|below|less than|<)\s*\$?\s*(\d+(?:\.\d+)?)/i
    );
    const hasCondition = Boolean(amountMatch) || lower.includes('if ');

    let waitDuration = 1;
    let waitUnit: WaitUnit = 'days';
    let hasWait = false;

    const waitMatch = lower.match(
      /wait\s+(?:for\s+)?(\d+|one|two|three|five|ten)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)/i
    );
    if (waitMatch) {
      hasWait = true;
      const wordToNum: Record<string, number> = {
        one: 1,
        two: 2,
        three: 3,
        five: 5,
        ten: 10,
      };
      const rawNum = waitMatch[1].toLowerCase();
      waitDuration = wordToNum[rawNum] ?? parseInt(rawNum, 10);
      const rawUnit = waitMatch[2].toLowerCase();
      if (rawUnit.startsWith('sec')) waitUnit = 'seconds';
      else if (rawUnit.startsWith('min')) waitUnit = 'minutes';
      else if (rawUnit.startsWith('h')) waitUnit = 'hours';
      else waitUnit = 'days';
    }

    const hasMessage =
      lower.includes('message') ||
      lower.includes('email') ||
      lower.includes('notify') ||
      lower.includes('send');

    const threshold = amountMatch ? Number(amountMatch[1]) : 500;
    const isLessThan =
      lower.includes('under ') || lower.includes('below ') || lower.includes('less than');

    const msgStepId = 'step_send_message';
    const waitStepId = 'step_wait';
    const taskStepId = 'step_run_task';
    const condStepId = 'step_condition';
    const branchStepId = 'step_branch';

    if (hasCondition) {
      steps.push({
        id: condStepId,
        name: `Check amount ${isLessThan ? '<' : '>'} $${threshold}`,
        type: 'condition',
        config: {
          field: 'amount',
          operator: isLessThan ? 'less_than' : 'greater_than',
          value: threshold,
        },
        nextStepId: branchStepId,
      });

      const trueTarget = hasWait ? waitStepId : hasMessage ? msgStepId : taskStepId;

      steps.push({
        id: branchStepId,
        name: 'Condition Branch',
        type: 'branch',
        config: {
          conditionStepId: condStepId,
        },
        trueStepId: trueTarget,
        falseStepId: null,
      });
    }

    if (hasWait) {
      steps.push({
        id: waitStepId,
        name: `Wait ${waitDuration} ${waitUnit}`,
        type: 'wait',
        config: {
          duration: waitDuration,
          unit: waitUnit,
        },
        nextStepId: hasMessage ? msgStepId : taskStepId,
      });
    }

    if (hasMessage || steps.length === 0) {
      steps.push({
        id: msgStepId,
        name: 'Send Follow-Up Message',
        type: 'message',
        config: {
          recipient: '{{customerEmail}}',
          subject:
            triggerType === 'new_order'
              ? 'Follow-up on your order #{{orderId}}'
              : 'Workflow Notification',
          content:
            triggerType === 'new_order'
              ? 'Hi {{customerName}}, thank you for your order of ${{amount}}. We wanted to follow up and make sure everything is great!'
              : 'Automated follow-up triggered by your workflow.',
        },
        nextStepId: null,
      });
    } else if (!hasWait && !hasMessage) {
      steps.push({
        id: taskStepId,
        name: 'Execute Automated Task',
        type: 'task',
        config: {
          taskName: 'automated_action',
          payload: { prompt },
        },
        nextStepId: null,
      });
    }

    const startStepId = steps[0].id;
    const definition: WorkflowDefinition = {
      startStepId,
      steps,
    };

    const validation = validateWorkflowDefinitionGraph(definition);
    if (!validation.valid) {
      throw new Error(`Fallback generated invalid workflow: ${validation.errors.join(', ')}`);
    }

    return {
      name:
        triggerType === 'new_order'
          ? 'Order Follow-Up Automation'
          : 'Automated Workflow',
      description: prompt,
      triggerType,
      definition: validation.data,
      source: 'deterministic_fallback',
    };
  }
}

export const aiWorkflowService = new AIWorkflowService();
