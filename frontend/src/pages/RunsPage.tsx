import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { workflowApi } from '../api/client';
import { WorkflowRun } from '../types/workflow';
import { StatusBadge } from '../components/StatusBadge';

export const RunsPage: React.FC = () => {
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRuns = async () => {
    try {
      const data = await workflowApi.listRuns();
      setRuns(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
    const timer = setInterval(() => void loadRuns(), 4000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Execution Monitoring</h2>
          <p className="text-sm text-slate-500">
            Live workflow run history, waiting schedules, and step execution progress
          </p>
        </div>
        <button
          onClick={() => void loadRuns()}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading runs...</div>
        ) : runs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No workflow runs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                <tr>
                  <th className="px-6 py-3">Run ID</th>
                  <th className="px-6 py-3">Workflow</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Current Step</th>
                  <th className="px-6 py-3">Next Run At</th>
                  <th className="px-6 py-3">Created</th>
                  <th className="px-6 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {runs.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
                      {run.id.slice(0, 8)}...
                    </td>
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      {run.workflow?.name || run.workflowId}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
                      {run.currentStepId || '—'}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">
                      {run.nextRunAt ? new Date(run.nextRunAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">
                      {new Date(run.createdAt).toLocaleString()}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Link
                        to={`/runs/${run.id}`}
                        className="text-indigo-600 hover:text-indigo-800 font-medium"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
