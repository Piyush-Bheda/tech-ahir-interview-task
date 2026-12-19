import React from 'react';

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  INACTIVE: 'bg-slate-100 text-slate-700 border-slate-200',
  DRAFT: 'bg-amber-100 text-amber-800 border-amber-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  SENT: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  RUNNING: 'bg-blue-100 text-blue-800 border-blue-200',
  PENDING: 'bg-slate-100 text-slate-700 border-slate-200',
  WAITING: 'bg-violet-100 text-violet-800 border-violet-200',
  FAILED: 'bg-rose-100 text-rose-800 border-rose-200',
  CANCELLED: 'bg-slate-200 text-slate-700 border-slate-300',
  SKIPPED: 'bg-slate-100 text-slate-500 border-slate-200',
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const style = STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}
    >
      {status}
    </span>
  );
};
