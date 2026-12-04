import axios from 'axios';

// Use 127.0.0.1 on local environments to avoid IPv6 [::1] DNS connection stalls on Windows
const API_BASE = 'http://127.0.0.1:8000';

export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 60000, // 60-second standard timeout to prevent infinite UI loading
});

// Attach JWT token to every request and configure dynamic timeouts
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ae_token');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }

  // Extend timeout for heavy AI evaluation workflows
  if (config.url && (config.url.includes('/workspace/evaluate') || config.url.includes('/evaluate'))) {
    config.timeout = 300000; // 5 minutes for comprehensive OCR and neural evaluation
  }

  return config;
});

// Handle 401 and connection timeouts with human-readable error messages
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('ae_token');
      localStorage.removeItem('ae_role');
      localStorage.removeItem('ae_user');
      window.location.href = '/';
    } else if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      if (!error.response) {
        error.response = {
          data: { detail: 'Request timed out. The server is taking longer than expected. Please try again.' },
          status: 408,
          statusText: 'Request Timeout',
          headers: {},
          config: error.config,
        };
      }
    } else if (error.message === 'Network Error' && !error.response) {
      error.response = {
        data: { detail: 'Cannot connect to AutoEval backend server (127.0.0.1:8000). Please ensure backend is running.' },
        status: 503,
        statusText: 'Service Unavailable',
        headers: {},
        config: error.config,
      };
    }
    return Promise.reject(error);
  }
);

export default api;
