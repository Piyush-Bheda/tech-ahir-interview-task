import { PrismaClient, WorkflowStatus, TriggerType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Workflow Automation Engine database...');

  const highValueOrderWorkflowId = '11111111-1111-4111-8111-111111111111';
  const manualWelcomeWorkflowId = '22222222-2222-4222-8222-222222222222';

  await prisma.workflow.upsert({
    where: { id: highValueOrderWorkflowId },
    update: {},
    create: {
      id: highValueOrderWorkflowId,
      name: 'High-Value Order Follow-Up',
      description:
        'When a new order arrives, if its amount is over $500, wait one day, then send a VIP follow-up message.',
      triggerType: TriggerType.new_order,
      status: WorkflowStatus.ACTIVE,
      definition: {
        startStepId: 'step_check_amount',
        steps: [
          {
            id: 'step_check_amount',
            name: 'Check Order Amount > $500',
            type: 'condition',
            config: {
              field: 'amount',
              operator: 'greater_than',
              value: 500,
            },
            nextStepId: 'step_branch_vip',
          },
          {
            id: 'step_branch_vip',
            name: 'VIP Order Branch',
            type: 'branch',
            config: {
              conditionStepId: 'step_check_amount',
            },
            trueStepId: 'step_wait_1_day',
            falseStepId: 'step_standard_task',
          },
          {
            id: 'step_wait_1_day',
            name: 'Wait 1 Day',
            type: 'wait',
            config: {
              duration: 1,
              unit: 'days',
            },
            nextStepId: 'step_send_vip_email',
          },
          {
            id: 'step_send_vip_email',
            name: 'Send VIP Follow-up Email',
            type: 'message',
            config: {
              recipient: '{{customerEmail}}',
              subject: 'Thank you for your VIP order #{{orderId}}!',
              content:
                'Hi {{customerName}}, thank you for your order of ${{amount}}. Our VIP concierge is checking in to ensure everything arrived smoothly.',
            },
            nextStepId: null,
          },
          {
            id: 'step_standard_task',
            name: 'Log Standard Order',
            type: 'task',
            config: {
              taskName: 'log_standard_order',
              payload: {
                tier: 'standard',
              },
            },
            nextStepId: null,
          },
        ],
      },
    },
  });

  await prisma.workflow.upsert({
    where: { id: manualWelcomeWorkflowId },
    update: {},
    create: {
      id: manualWelcomeWorkflowId,
      name: 'Quick Manual Onboarding Sequence',
      description:
        'Manually triggered workflow that runs an onboarding task, waits 5 seconds, and sends a welcome message.',
      triggerType: TriggerType.manual,
      status: WorkflowStatus.ACTIVE,
      definition: {
        startStepId: 'step_provision_account',
        steps: [
          {
            id: 'step_provision_account',
            name: 'Provision Customer Workspace',
            type: 'task',
            config: {
              taskName: 'provision_workspace',
              payload: {
                plan: 'starter',
              },
            },
            nextStepId: 'step_short_wait',
          },
          {
            id: 'step_short_wait',
            name: 'Wait 5 Seconds',
            type: 'wait',
            config: {
              duration: 5,
              unit: 'seconds',
            },
            nextStepId: 'step_welcome_message',
          },
          {
            id: 'step_welcome_message',
            name: 'Send Welcome Message',
            type: 'message',
            config: {
              recipient: '{{email}}',
              subject: 'Welcome to the platform, {{name}}!',
              content: 'Your workspace is ready. Let us know if you need anything.',
            },
            nextStepId: null,
          },
        ],
      },
    },
  });

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
