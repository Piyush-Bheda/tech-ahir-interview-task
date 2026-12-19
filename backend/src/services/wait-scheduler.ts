import { WaitConfig, WaitUnit } from '../types/workflow';

const UNIT_TO_MS: Record<WaitUnit, number> = {
  seconds: 1000,
  minutes: 60 * 1000,
  hours: 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
};

export interface WaitSchedule {
  delayMs: number;
  nextRunAt: Date;
}

export function calculateWaitSchedule(
  config: WaitConfig,
  now: Date = new Date()
): WaitSchedule {
  const multiplier = UNIT_TO_MS[config.unit];
  if (!multiplier) {
    throw new Error(`Unsupported wait unit: ${String(config.unit)}`);
  }

  const delayMs = Math.max(0, Math.round(config.duration * multiplier));
  const nextRunAt = new Date(now.getTime() + delayMs);

  return {
    delayMs,
    nextRunAt,
  };
}
