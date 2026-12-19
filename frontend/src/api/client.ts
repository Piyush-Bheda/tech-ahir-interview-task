import axios from 'axios';
import {
  DashboardStats,
  MessageLog,
  TriggerType,
  Workflow,
  WorkflowDefinition,
  WorkflowRun,
  WorkflowStatus,
} from '../types/workflow';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

export const workflowApi = {
  getDashboardStats: async (): Promise<DashboardStats> => {
    const res = await api.get<{ data: DashboardStats }>('/dashboard/stats');
    return res.data.data;
  },

  listWorkflows: async (): Promise<Workflow[]> => {
    const res = await api.get<{ data: Workflow[] }>('/workflows');
    return res.data.data;
  },

  getWorkflow: async (id: string): Promise<Workflow> => {
    const res = await api.get<{ data: Workflow }>(`/workflows/${id}`);
    return res.data.data;
  },

  createWorkflow: async (payload: {
    name: string;
    description: string;
    triggerType: TriggerType;
    status: WorkflowStatus;
    definition: WorkflowDefinition;
  }): Promise<Workflow> => {
    const res = await api.post<{ data: Workflow }>('/workflows', payload);
    return res.data.data;
  },

  updateWorkflow: async (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      triggerType: TriggerType;
      status: WorkflowStatus;
      definition: WorkflowDefinition;
    }>
  ): Promise<Workflow> => {
    const res = await api.put<{ data: Workflow }>(`/workflows/${id}`, payload);
    return res.data.data;
  },

  updateWorkflowStatus: async (id: string, status: WorkflowStatus): Promise<Workflow> => {
    const res = await api.patch<{ data: Workflow }>(`/workflows/${id}/status`, { status });
    return res.data.data;
  },

  deleteWorkflow: async (id: string): Promise<void> => {
    await api.delete(`/workflows/${id}`);
  },

  triggerWorkflow: async (
    id: string,
    payload: Record<string, unknown>,
    isTest = false
  ): Promise<WorkflowRun> => {
    const endpoint = isTest ? `/workflows/${id}/test` : `/workflows/${id}/trigger`;
    const res = await api.post<{ data: WorkflowRun }>(endpoint, payload);
    return res.data.data;
  },

  listRuns: async (params?: { workflowId?: string; status?: string }): Promise<WorkflowRun[]> => {
    const res = await api.get<{ data: WorkflowRun[] }>('/runs', { params });
    return res.data.data;
  },

  getRun: async (id: string): Promise<WorkflowRun> => {
    const res = await api.get<{ data: WorkflowRun }>(`/runs/${id}`);
    return res.data.data;
  },

  listMessages: async (): Promise<MessageLog[]> => {
    const res = await api.get<{ data: MessageLog[] }>('/messages');
    return res.data.data;
  },

  generateWorkflowFromAI: async (prompt: string): Promise<{
    name: string;
    description: string;
    triggerType: TriggerType;
    definition: WorkflowDefinition;
    source: 'llm' | 'deterministic_fallback';
  }> => {
    const res = await api.post('/ai/generate-workflow', { prompt });
    return res.data.data;
  },
};
