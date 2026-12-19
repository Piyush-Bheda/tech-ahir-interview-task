import { Message, MessageStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { MessageConfig } from '../types/workflow';
import { interpolateTemplate } from '../utils/template';

export interface SendMessageResult {
  message: Message;
  alreadySent: boolean;
}

export class MessageService {
  /**
   * Idempotent simulated message delivery adapter.
   * Uses a unique idempotencyKey constraint in PostgreSQL so that retries or
   * crash recoveries after delivery cannot send/record the same message twice.
   *
   * Note: For real external email/SMS providers, atomic DB transactions alone
   * do not guarantee exactly-once delivery across network boundaries; production
   * systems must pass the idempotencyKey to a provider that supports idempotent
   * requests or use an outbox + reconciliation loop.
   */
  async sendIdempotentMessage(params: {
    runId: string;
    stepId: string;
    idempotencyKey: string;
    config: MessageConfig;
    context: Record<string, unknown>;
  }): Promise<SendMessageResult> {
    const recipient =
      interpolateTemplate(params.config.recipient, params.context) ||
      'customer@example.com';
    const subject = interpolateTemplate(params.config.subject, params.context);
    const content = interpolateTemplate(params.config.content, params.context);

    // 1. Check if already sent
    const existing = await prisma.message.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });

    if (existing && existing.status === MessageStatus.SENT) {
      return { message: existing, alreadySent: true };
    }

    // 2. Claim or create PENDING record atomically
    let record: Message;
    if (!existing) {
      try {
        record = await prisma.message.create({
          data: {
            runId: params.runId,
            stepId: params.stepId,
            idempotencyKey: params.idempotencyKey,
            recipient,
            subject,
            content,
            status: MessageStatus.PENDING,
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          // Concurrent worker created it first; fetch and check status
          const raced = await prisma.message.findUniqueOrThrow({
            where: { idempotencyKey: params.idempotencyKey },
          });
          if (raced.status === MessageStatus.SENT) {
            return { message: raced, alreadySent: true };
          }
          record = raced;
        } else {
          throw err;
        }
      }
    } else {
      record = existing;
    }

    // 3. Perform simulated delivery (external call would happen here)
    // Only mark SENT after delivery succeeds.
    const sentAt = new Date();
    const updated = await prisma.message.update({
      where: { id: record.id },
      data: {
        recipient,
        subject,
        content,
        status: MessageStatus.SENT,
        sentAt,
      },
    });

    return { message: updated, alreadySent: false };
  }

  async listMessages(limit = 100) {
    return prisma.message.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        run: {
          select: {
            id: true,
            workflowId: true,
            status: true,
            workflow: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });
  }
}

export const messageService = new MessageService();
