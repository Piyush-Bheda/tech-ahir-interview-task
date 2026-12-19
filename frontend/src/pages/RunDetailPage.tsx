import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { workflowApi } from '../api/client';
import { WorkflowRun } from '../types/workflow';
import { StatusBadge } from '../components/StatusBadge';

export const RunDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRun = async () => {
    if (!id) return;
    try {
      const data = await workflowApi.getRun(id);
      setRun(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load run');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRun();
    const timer = setInterval(() => void loadRun(), 3000);
    return () => clearInterval(timer);
  }, [id]);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading run details...</div>;
  }

  if (error || !run) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg">
        {error || 'Run not found'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/runs"
            className="p-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold text-slate-900">
                {run.workflow?.name || 'Workflow Run'}
              </h2>
              <StatusBadge status={run.status} />
            </div>
            <p className="text-xs font-mono text-slate-500 mt-0.5">Run ID: {run.id}</p>
          </div>
        </div>
        <button
          onClick={() => void loadRun()}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {run.error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg text-sm">
          <strong>Run Error:</strong> {run.error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Current Step</div>
          <div className="font-mono text-sm font-semibold mt-1">
            {run.currentStepId || '—'}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Next Run At</div>
          <div className="text-sm font-medium mt-1">
            {run.nextRunAt ? new Date(run.nextRunAt).toLocaleString() : '—'}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Started At</div>
          <div className="text-sm font-medium mt-1">
            {run.startedAt ? new Date(run.startedAt).toLocaleString() : '—'}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500">Completed At</div>
          <div className="text-sm font-medium mt-1">
            {run.completedAt ? new Date(run.completedAt).toLocaleString() : '—'}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm">
        <h3 className="font-semibold text-slate-900">Step-by-Step Execution</h3>
        {!run.stepExecutions || run.stepExecutions.length === 0 ? (
          <p className="text-sm text-slate-500">No steps executed yet (pending worker pickup).</p>
        ) : (
          <div className="space-y-3">
            {run.stepExecutions.map((step) => (
              <div
                key={step.id}
                className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-xs font-semibold uppercase">
                      {step.stepType}
                    </span>
                    <span className="font-mono text-sm font-medium text-slate-900">
                      {step.stepId}
                    </span>
                    <span className="text-xs text-slate-500">
                      (attempts: {step.attempts})
                    </span>
                  </div>
                  <StatusBadge status={step.status} />
                </div>
                {step.error && (
                  <div className="text-xs text-rose-700 bg-rose-50 p-2 rounded">
                    {step.error}
                  </div>
                )}
                {step.output && (
                  <pre className="text-xs font-mono bg-slate-900 text-emerald-300 p-3 rounded-md overflow-x-auto">
                    {JSON.stringify(step.output, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-900 mb-2">Trigger Payload</h3>
          <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3 rounded-lg overflow-auto max-h-64">
            {JSON.stringify(run.triggerPayload, null, 2)}
          </pre>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-900 mb-2">Execution Context</h3>
          <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3 rounded-lg overflow-auto max-h-64">
            {JSON.stringify(run.executionContext, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
};
