import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Save, Edit } from 'lucide-react';
import { workflowApi } from '../api/client';
import { TriggerType, WorkflowDefinition } from '../types/workflow';

export const AIGeneratorPage: React.FC = () => {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState(
    'When a new order arrives, if the amount is above $500, wait 1 day and send a follow-up email.'
  );
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    name: string;
    description: string;
    triggerType: TriggerType;
    definition: WorkflowDefinition;
    source: string;
  } | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      const result = await workflowApi.generateWorkflowFromAI(prompt);
      setDraft(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate workflow');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (activate: boolean, openInBuilder = false) => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const created = await workflowApi.createWorkflow({
        name: draft.name,
        description: draft.description,
        triggerType: draft.triggerType,
        status: activate ? 'ACTIVE' : 'DRAFT',
        definition: draft.definition,
      });
      if (openInBuilder) {
        navigate(`/workflows/${created.id}/edit`);
      } else {
        navigate('/workflows');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save workflow');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">AI Workflow Generator</h2>
        <p className="text-sm text-slate-500">
          Describe your automation in plain English. Generated workflows are schema-validated
          and editable before saving.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleGenerate(e)}
        className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm"
      >
        <label className="block text-sm font-medium text-slate-700">
          Describe your workflow
        </label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          placeholder="e.g. When a new order arrives, if amount is over $500, wait 1 day and send a VIP follow-up email."
        />
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500">
            Uses configured LLM API if AI_API_KEY is set, or deterministic parser fallback.
          </span>
          <button
            type="submit"
            disabled={generating || !prompt.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Generating...' : 'Generate Workflow'}
          </button>
        </div>
      </form>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg text-sm">
          {error}
        </div>
      )}

      {draft && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Generated Preview</h3>
              <p className="text-xs text-slate-500">Source: {draft.source}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={saving}
                onClick={() => void handleSave(false, true)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                <Edit className="w-4 h-4" />
                Save &amp; Edit in Builder
              </button>
              <button
                disabled={saving}
                onClick={() => void handleSave(true, false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
              >
                <Save className="w-4 h-4" />
                Save &amp; Activate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Workflow Name
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trigger Type
              </label>
              <select
                value={draft.triggerType}
                onChange={(e) =>
                  setDraft({ ...draft, triggerType: e.target.value as TriggerType })
                }
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="new_order">new_order</option>
                <option value="manual">manual</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-700">
              Generated Steps ({draft.definition.steps.length})
            </h4>
            {draft.definition.steps.map((step, index) => (
              <div
                key={step.id}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm text-slate-900">
                    {index + 1}. {step.name}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-xs font-semibold uppercase">
                    {step.type}
                  </span>
                </div>
                <pre className="text-xs font-mono text-slate-600 overflow-x-auto">
                  {JSON.stringify(step.config)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
