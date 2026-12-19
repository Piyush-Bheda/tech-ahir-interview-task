import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Plus, Trash2, Edit, Power } from 'lucide-react';
import { workflowApi } from '../api/client';
import { Workflow } from '../types/workflow';
import { StatusBadge } from '../components/StatusBadge';

export const WorkflowListPage: React.FC = () => {
  const navigate = useNavigate();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [triggerModalWorkflow, setTriggerModalWorkflow] = useState<Workflow | null>(null);
  const [triggerPayloadText, setTriggerPayloadText] = useState(
    JSON.stringify(
      {
        orderId: 'ORD-1001',
        amount: 750,
        customerName: 'Alice Johnson',
        customerEmail: 'alice@example.com',
      },
      null,
      2
    )
  );
  const [triggering, setTriggering] = useState(false);

  const loadWorkflows = async () => {
    try {
      const data = await workflowApi.listWorkflows();
      setWorkflows(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workflows');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkflows();
  }, []);

  const handleToggleStatus = async (wf: Workflow) => {
    const nextStatus = wf.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await workflowApi.updateWorkflowStatus(wf.id, nextStatus);
      await loadWorkflows();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleDelete = async (wf: Workflow) => {
    if (!window.confirm(`Delete workflow "${wf.name}"? This also deletes its runs.`)) {
      return;
    }
    try {
      await workflowApi.deleteWorkflow(wf.id);
      await loadWorkflows();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete workflow');
    }
  };

  const handleTriggerSubmit = async (isTest: boolean) => {
    if (!triggerModalWorkflow) return;
    setTriggering(true);
    try {
      const parsed = JSON.parse(triggerPayloadText) as Record<string, unknown>;
      const run = await workflowApi.triggerWorkflow(
        triggerModalWorkflow.id,
        parsed,
        isTest
      );
      setTriggerModalWorkflow(null);
      navigate(`/runs/${run.id}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to trigger workflow');
    } finally {
      setTriggering(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Workflows</h2>
          <p className="text-sm text-slate-500">
            Manage automated workflows, triggers, and execution pipelines
          </p>
        </div>
        <Link
          to="/workflows/new"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" />
          Create Workflow
        </Link>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading workflows...</div>
        ) : workflows.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No workflows found. Create your first workflow or use the AI Generator.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                <tr>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Trigger</th>
                  <th className="px-6 py-3">Steps</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Last Execution</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {workflows.map((wf) => (
                  <tr key={wf.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{wf.name}</div>
                      {wf.description && (
                        <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                          {wf.description}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs">
                        {wf.triggerType}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      {wf.definition?.steps?.length ?? 0}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={wf.status} />
                    </td>
                    <td className="px-6 py-4 text-slate-500">
                      {wf.lastRun ? (
                        <Link
                          to={`/runs/${wf.lastRun.id}`}
                          className="inline-flex items-center gap-2 hover:underline"
                        >
                          <StatusBadge status={wf.lastRun.status} />
                          <span className="text-xs">
                            {new Date(wf.lastRun.createdAt).toLocaleDateString()}
                          </span>
                        </Link>
                      ) : (
                        'Never'
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setTriggerModalWorkflow(wf)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium"
                          title="Trigger Workflow"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Run
                        </button>
                        <button
                          onClick={() => void handleToggleStatus(wf)}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
                          title={wf.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <Link
                          to={`/workflows/${wf.id}/edit`}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </Link>
                        <button
                          onClick={() => void handleDelete(wf)}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {triggerModalWorkflow && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              Trigger: {triggerModalWorkflow.name}
            </h3>
            <p className="text-xs text-slate-500">
              Provide JSON trigger payload (e.g. order amount, customer email).
            </p>
            <textarea
              value={triggerPayloadText}
              onChange={(e) => setTriggerPayloadText(e.target.value)}
              rows={8}
              className="w-full font-mono text-xs border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setTriggerModalWorkflow(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={triggering}
                onClick={() => void handleTriggerSubmit(true)}
                className="px-4 py-2 rounded-lg border border-indigo-300 text-indigo-700 text-sm font-medium hover:bg-indigo-50 disabled:opacity-50"
              >
                Test Run
              </button>
              {triggerModalWorkflow.status === 'ACTIVE' && (
                <button
                  disabled={triggering}
                  onClick={() => void handleTriggerSubmit(false)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  Trigger Active
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
