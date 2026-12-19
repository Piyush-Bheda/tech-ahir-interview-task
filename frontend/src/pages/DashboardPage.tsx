import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  XCircle,
  GitBranch,
  Clock,
  Mail,
  Plus,
  Sparkles,
} from 'lucide-react';
import { workflowApi } from '../api/client';
import { DashboardStats } from '../types/workflow';
import { StatusBadge } from '../components/StatusBadge';

export const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    try {
      const data = await workflowApi.getDashboardStats();
      setStats(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard stats');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
    const interval = setInterval(() => void loadStats(), 5000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div className="text-slate-500 py-12 text-center">Loading dashboard...</div>;
  }

  if (error || !stats) {
    return (
      <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-lg">
        {error || 'Unable to load dashboard'}
      </div>
    );
  }

  const cards = [
    { label: 'Total Workflows', value: stats.totalWorkflows, icon: GitBranch, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Active Workflows', value: stats.activeWorkflows, icon: Activity, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Total Executions', value: stats.totalExecutions, icon: Clock, color: 'text-slate-600 bg-slate-100' },
    { label: 'Successful Runs', value: stats.successfulExecutions, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Failed Runs', value: stats.failedExecutions, icon: XCircle, color: 'text-rose-600 bg-rose-50' },
    { label: 'Messages Sent', value: stats.totalMessages, icon: Mail, color: 'text-violet-600 bg-violet-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Dashboard</h2>
          <p className="text-sm text-slate-500">
            Real-time overview of workflows, executions, and message delivery
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/ai-generator"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-sm font-medium hover:bg-indigo-100"
          >
            <Sparkles className="w-4 h-4" />
            AI Generator
          </Link>
          <Link
            to="/workflows/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            New Workflow
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between shadow-sm"
            >
              <div>
                <p className="text-sm font-medium text-slate-500">{card.label}</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{card.value}</p>
              </div>
              <div className={`w-11 h-11 rounded-lg flex items-center justify-center ${card.color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Recent Workflow Runs</h3>
          <Link to="/runs" className="text-sm text-indigo-600 hover:text-indigo-700 font-medium">
            View all
          </Link>
        </div>
        {stats.recentRuns.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No workflow runs yet. Trigger a workflow from the Workflows page to see executions here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                <tr>
                  <th className="px-6 py-3">Workflow</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Current Step</th>
                  <th className="px-6 py-3">Started</th>
                  <th className="px-6 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {stats.recentRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3.5 font-medium text-slate-900">
                      {run.workflow?.name || run.workflowId}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 font-mono text-xs">
                      {run.currentStepId || '—'}
                    </td>
                    <td className="px-6 py-3.5 text-slate-500">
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
