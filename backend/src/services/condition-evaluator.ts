import { ConditionConfig } from '../types/workflow';
import { getNestedValue } from '../utils/template';

export interface ConditionEvaluationResult {
  matched: boolean;
  field: string;
  operator: ConditionConfig['operator'];
  actualValue: unknown;
  expectedValue: ConditionConfig['value'];
}

export function evaluateCondition(
  config: ConditionConfig,
  context: Record<string, unknown>
): ConditionEvaluationResult {
  const actualValue = getNestedValue(context, config.field);
  const expectedValue = config.value;
  let matched = false;

  switch (config.operator) {
    case 'greater_than': {
      const actualNum = Number(actualValue);
      const expectedNum = Number(expectedValue);
      matched =
        actualValue !== undefined &&
        actualValue !== null &&
        !Number.isNaN(actualNum) &&
        !Number.isNaN(expectedNum) &&
        actualNum > expectedNum;
      break;
    }
    case 'less_than': {
      const actualNum = Number(actualValue);
      const expectedNum = Number(expectedValue);
      matched =
        actualValue !== undefined &&
        actualValue !== null &&
        !Number.isNaN(actualNum) &&
        !Number.isNaN(expectedNum) &&
        actualNum < expectedNum;
      break;
    }
    case 'equal_to': {
      if (typeof expectedValue === 'number') {
        matched = Number(actualValue) === expectedValue;
      } else if (typeof expectedValue === 'boolean') {
        matched = Boolean(actualValue) === expectedValue;
      } else {
        matched = String(actualValue ?? '') === String(expectedValue);
      }
      break;
    }
    case 'not_equal_to': {
      if (typeof expectedValue === 'number') {
        matched = Number(actualValue) !== expectedValue;
      } else if (typeof expectedValue === 'boolean') {
        matched = Boolean(actualValue) !== expectedValue;
      } else {
        matched = String(actualValue ?? '') !== String(expectedValue);
      }
      break;
    }
    case 'contains': {
      if (Array.isArray(actualValue)) {
        matched = actualValue.map(String).includes(String(expectedValue));
      } else if (actualValue !== undefined && actualValue !== null) {
        matched = String(actualValue)
          .toLowerCase()
          .includes(String(expectedValue).toLowerCase());
      } else {
        matched = false;
      }
      break;
    }
    default: {
      throw new Error(`Unsupported condition operator: ${String(config.operator)}`);
    }
  }

  return {
    matched,
    field: config.field,
    operator: config.operator,
    actualValue,
    expectedValue,
  };
}
