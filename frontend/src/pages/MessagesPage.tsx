import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { workflowApi } from '../api/client';
import { MessageLog } from '../types/workflow';
import { StatusBadge } from '../components/StatusBadge';

export const MessagesPage: React.FC = () => {
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMessages = async () => {
    try {
      const data = await workflowApi.listMessages();
      setMessages(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMessages();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Message Logs</h2>
          <p className="text-sm text-slate-500">
            Idempotent simulated email/message deliveries persisted in PostgreSQL
          </p>
        </div>
        <button
          onClick={() => void loadMessages()}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm hover:bg-slate-50"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading messages...</div>
        ) : messages.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No messages have been sent yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
                <tr>
                  <th className="px-6 py-3">Recipient</th>
                  <th className="px-6 py-3">Subject &amp; Content</th>
                  <th className="px-6 py-3">Workflow Run</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Idempotency Key</th>
                  <th className="px-6 py-3">Sent At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {messages.map((msg) => (
                  <tr key={msg.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 font-medium text-slate-900">{msg.recipient}</td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{msg.subject}</div>
                      <div className="text-xs text-slate-500 mt-0.5 max-w-md truncate">
                        {msg.content}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <Link
                        to={`/runs/${msg.runId}`}
                        className="text-indigo-600 hover:underline text-xs font-mono"
                      >
                        {msg.run?.workflow?.name || msg.runId.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={msg.status} />
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-500">
                      {msg.idempotencyKey}
                    </td>
                    <td className="px-6 py-4 text-slate-500 text-xs">
                      {msg.sentAt ? new Date(msg.sentAt).toLocaleString() : '—'}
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
