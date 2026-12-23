import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired/invalid token anywhere logs the user out.
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const isAuthCall = err.config?.url?.startsWith('/auth/login') || err.config?.url?.startsWith('/auth/register');
    if (err.response?.status === 401 && !isAuthCall) {
      localStorage.removeItem('token');
      window.dispatchEvent(new Event('auth:logout'));
    }
    return Promise.reject(err);
  }
);

// Turns an API/network error into a message for the UI, including field-level details.
export function errorMessage(err) {
  const apiErr = err.response?.data?.error;
  if (!apiErr) return err.code === 'ERR_NETWORK' ? 'Cannot reach the server' : err.message;
  if (apiErr.details?.length) return apiErr.details.map((d) => `${d.field}: ${d.message}`).join(' · ');
  return apiErr.message;
}

export default api;
