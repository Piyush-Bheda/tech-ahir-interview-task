import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2, Save, CheckCircle } from 'lucide-react';
import { workflowApi } from '../api/client';
import {
  StepType,
  TriggerType,
  WorkflowDefinition,
  WorkflowStatus,
  WorkflowStep,
} from '../types/workflow';

function createDefaultStep(type: StepType, index: number): WorkflowStep {
  const id = `step_${index}_${Date.now().toString(36)}`;
  switch (type) {
    case 'condition':
      return {
        id,
        name: 'Check Condition',
        type: 'condition',
        config: { field: 'amount', operator: 'greater_than', value: 500 },
        nextStepId: null,
      };
    case 'branch':
      return {
        id,
        name: 'Conditional Branch',
        type: 'branch',
        config: { conditionStepId: '' },
        trueStepId: null,
        falseStepId: null,
      };
    case 'task':
      return {
        id,
        name: 'Execute Task',
        type: 'task',
        config: { taskName: 'process_order', payload: {} },
        nextStepId: null,
      };
    case 'wait':
      return {
        id,
        name: 'Wait Delay',
        type: 'wait',
        config: { duration: 10, unit: 'seconds' },
        nextStepId: null,
      };
    case 'message':
      return {
        id,
        name: 'Send Message',
        type: 'message',
        config: {
          recipient: '{{customerEmail}}',
          subject: 'Workflow Notification',
          content: 'Hello {{customerName}}, your workflow step completed.',
        },
        nextStepId: null,
      };
  }
}

export const WorkflowBuilderPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(id);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState<TriggerType>('new_order');
  const [startStepId, setStartStepId] = useState('');
  const [steps, setSteps] = useState<WorkflowStep[]>([]);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      const initialStep = createDefaultStep('task', 1);
      setSteps([initialStep]);
      setStartStepId(initialStep.id);
      return;
    }

    workflowApi
      .getWorkflow(id)
      .then((wf) => {
        setName(wf.name);
        setDescription(wf.description);
        setTriggerType(wf.triggerType);
        setStartStepId(wf.definition.startStepId);
        setSteps(wf.definition.steps);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load workflow');
      })
      .finally(() => setLoading(false));
  }, [id]);

  const addStep = (type: StepType) => {
    const newStep = createDefaultStep(type, steps.length + 1);
    setSteps((prev) => {
      const updated = [...prev, newStep];
      if (updated.length === 1) {
        setStartStepId(newStep.id);
      }
      return updated;
    });
  };

  const removeStep = (stepId: string) => {
    setSteps((prev) => {
      const filtered = prev.filter((s) => s.id !== stepId);
      if (startStepId === stepId) {
        setStartStepId(filtered[0]?.id || '');
      }
      return filtered.map((s) => ({
        ...s,
        nextStepId: s.nextStepId === stepId ? null : s.nextStepId,
        trueStepId: s.trueStepId === stepId ? null : s.trueStepId,
        falseStepId: s.falseStepId === stepId ? null : s.falseStepId,
      }));
    });
  };

  const updateStep = (stepId: string, patch: Partial<WorkflowStep>) => {
    setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, ...patch } : s)));
  };

  const updateStepConfig = (stepId: string, configPatch: Record<string, unknown>) => {
    setSteps((prev) =>
      prev.map((s) =>
        s.id === stepId ? { ...s, config: { ...s.config, ...configPatch } } : s
      )
    );
  };

  const handleSave = async (targetStatus: WorkflowStatus) => {
    setError(null);
    setSaving(true);
    try {
      const definition: WorkflowDefinition = {
        startStepId: startStepId || steps[0]?.id || '',
        steps,
      };
      if (isEditing && id) {
        await workflowApi.updateWorkflow(id, {
          name,
          description,
          triggerType,
          status: targetStatus,
          definition,
        });
      } else {
        await workflowApi.createWorkflow({
          name,
          description,
          triggerType,
          status: targetStatus,
          definition,
        });
      }
      navigate('/workflows');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string; details?: string[] } } })
          ?.response?.data?.details?.join('; ') ||
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        (err instanceof Error ? err.message : 'Failed to save workflow');
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading workflow...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            {isEditing ? 'Edit Workflow' : 'Workflow Builder'}
          </h2>
          <p className="text-sm text-slate-500">
            Configure trigger, sequential steps, conditions, branches, waits, and messages
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            disabled={saving}
            onClick={() => void handleSave('DRAFT')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            Save Draft
          </button>
          <button
            disabled={saving}
            onClick={() => void handleSave('ACTIVE')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            <CheckCircle className="w-4 h-4" />
            Save &amp; Activate
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <h3 className="font-semibold text-slate-900">1. Workflow Metadata &amp; Trigger</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Workflow Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. High-Value Order Follow-Up"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Trigger Type
                </label>
                <select
                  value={triggerType}
                  onChange={(e) => setTriggerType(e.target.value as TriggerType)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="new_order">New Order (new_order)</option>
                  <option value="manual">Manual Trigger (manual)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Describe what this automation does..."
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Start Step
              </label>
              <select
                value={startStepId}
                onChange={(e) => setStartStepId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                {steps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900">2. Workflow Steps</h3>
              <div className="flex flex-wrap gap-2">
                {(['condition', 'branch', 'task', 'wait', 'message'] as StepType[]).map(
                  (type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => addStep(type)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium capitalize"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {type}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="space-y-4">
              {steps.map((step, idx) => (
                <div
                  key={step.id}
                  className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-xs font-semibold uppercase">
                        {step.type}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        #{idx + 1} · {step.id}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStep(step.id)}
                      className="text-rose-600 hover:text-rose-800 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Step Name
                    </label>
                    <input
                      type="text"
                      value={step.name}
                      onChange={(e) => updateStep(step.id, { name: e.target.value })}
                      className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm bg-white"
                    />
                  </div>

                  {step.type === 'condition' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Field</label>
                        <input
                          type="text"
                          value={String(step.config.field || '')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { field: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Operator</label>
                        <select
                          value={String(step.config.operator || 'greater_than')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { operator: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        >
                          <option value="greater_than">Greater Than</option>
                          <option value="less_than">Less Than</option>
                          <option value="equal_to">Equal To</option>
                          <option value="not_equal_to">Not Equal To</option>
                          <option value="contains">Contains</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Value</label>
                        <input
                          type="text"
                          value={String(step.config.value ?? '')}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw);
                            updateStepConfig(step.id, {
                              value: raw !== '' && !Number.isNaN(num) ? num : raw,
                            });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {step.type === 'task' && (
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Task Name</label>
                      <input
                        type="text"
                        value={String(step.config.taskName || '')}
                        onChange={(e) =>
                          updateStepConfig(step.id, { taskName: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                      />
                    </div>
                  )}

                  {step.type === 'wait' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Duration</label>
                        <input
                          type="number"
                          min={1}
                          value={Number(step.config.duration || 1)}
                          onChange={(e) =>
                            updateStepConfig(step.id, {
                              duration: Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Unit</label>
                        <select
                          value={String(step.config.unit || 'seconds')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { unit: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        >
                          <option value="seconds">Seconds</option>
                          <option value="minutes">Minutes</option>
                          <option value="hours">Hours</option>
                          <option value="days">Days</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {step.type === 'message' && (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Recipient</label>
                        <input
                          type="text"
                          value={String(step.config.recipient || '')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { recipient: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Subject</label>
                        <input
                          type="text"
                          value={String(step.config.subject || '')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { subject: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Content</label>
                        <textarea
                          rows={2}
                          value={String(step.config.content || '')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { content: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {step.type === 'branch' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          Condition Step
                        </label>
                        <select
                          value={String(step.config.conditionStepId || '')}
                          onChange={(e) =>
                            updateStepConfig(step.id, { conditionStepId: e.target.value })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        >
                          <option value="">Last Condition</option>
                          {steps
                            .filter((s) => s.type === 'condition' && s.id !== step.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          If True &rarr; Next Step
                        </label>
                        <select
                          value={step.trueStepId || ''}
                          onChange={(e) =>
                            updateStep(step.id, {
                              trueStepId: e.target.value || null,
                            })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        >
                          <option value="">End Workflow</option>
                          {steps
                            .filter((s) => s.id !== step.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.id})
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          If False &rarr; Next Step
                        </label>
                        <select
                          value={step.falseStepId || ''}
                          onChange={(e) =>
                            updateStep(step.id, {
                              falseStepId: e.target.value || null,
                            })
                          }
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        >
                          <option value="">End Workflow</option>
                          {steps
                            .filter((s) => s.id !== step.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.id})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">
                        Next Step
                      </label>
                      <select
                        value={step.nextStepId || ''}
                        onChange={(e) =>
                          updateStep(step.id, {
                            nextStepId: e.target.value || null,
                          })
                        }
                        className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                      >
                        <option value="">End Workflow</option>
                        {steps
                          .filter((s) => s.id !== step.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.id})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-slate-900 text-slate-100 rounded-xl p-5 shadow-sm">
            <h3 className="font-semibold text-sm mb-3">Workflow Definition Preview</h3>
            <pre className="text-xs font-mono overflow-auto max-h-[600px] text-emerald-300">
              {JSON.stringify({ startStepId, steps }, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
