import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('kharchaklick_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export const authApi = {
  register: (payload) => api.post('/auth/register', payload),
  login: (payload) => api.post('/auth/login', payload),
  me: () => api.get('/auth/me'),
}

export const financeApi = {
  summary: (params = {}) => api.get('/analytics/summary', { params }),
  monthly: (params = {}) => api.get('/analytics/monthly', { params }),
  spendingIntelligence: (params = {}) => api.get('/analytics/spending-intelligence', { params }),
  explainSpending: (payload = {}) => api.post('/ai/explain-spending', payload),
  suggestCategory: (payload) => api.post('/ai/suggest-category', payload),
  categories: (params = {}) => api.get('/analytics/categories', { params }),
  insights: (params = {}) => api.get('/analytics/insights', { params }),
  transactions: (params = {}) => api.get('/transactions/', { params }),
  createTransaction: (payload) => api.post('/transactions/', payload),
  scanReceipt: (formData) => api.post('/receipts/scan', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  confirmReceipt: (payload) => api.post('/receipts/confirm', payload),
  updateTransaction: (id, payload) => api.patch(`/transactions/${id}`, payload),
  deleteTransaction: (id) => api.delete(`/transactions/${id}`),
  budgets: (params = {}) => api.get('/budgets/', { params }),
  budgetUtilization: (params = {}) => api.get('/budgets/utilization', { params }),
  createBudget: (payload) => api.post('/budgets/', payload),
  updateBudget: (id, payload) => api.patch(`/budgets/${id}`, payload),
  deleteBudget: (id) => api.delete(`/budgets/${id}`),
  savingsGoals: () => api.get('/savings-goals/'),
  createSavingsGoal: (payload) => api.post('/savings-goals/', payload),
  updateSavingsGoal: (id, payload) => api.patch(`/savings-goals/${id}`, payload),
  deleteSavingsGoal: (id) => api.delete(`/savings-goals/${id}`),
  addSavingsContribution: (id, payload) => api.post(`/savings-goals/${id}/contributions`, payload),
}

export const aiChatApi = {
  send: (payload) => api.post('/ai/chat', payload),
  conversations: () => api.get('/ai/conversations'),
  conversation: (id) => api.get(`/ai/conversations/${id}`),
  deleteConversation: (id) => api.delete(`/ai/conversations/${id}`),
}

export default api
