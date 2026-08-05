/**
 * API base URL - sabhi pages yahi se API call karenge.
 */

// Dynamically detect current host to ensure API connection works on any network
const isLocalhost = Boolean(
  typeof window !== 'undefined' && (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '[::1]' ||
    window.location.hostname.match(/^127(?:\.(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}$/)
  )
);

function trimBase(url) {
  if (url == null || url === '') return '';
  const s = String(url).trim();
  return s.endsWith('/') ? s.slice(0, -1) : s;
}

const envRaw = import.meta.env.VITE_API_URL;
const trimmedEnv = envRaw != null ? String(envRaw).trim() : '';
const pointsToLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(trimmedEnv);

/**
 * Dev + localhost: use '' so requests go to Vite (5173) and proxy to backend (3001).
 * Set VITE_API_URL to a remote URL (e.g. Railway) to hit that API while developing.
 */
let resolvedBase;
if (import.meta.env.DEV && typeof window !== 'undefined' && isLocalhost) {
  if (trimmedEnv && !pointsToLocalApi) {
    resolvedBase = trimBase(trimmedEnv);
  } else {
    resolvedBase = '';
  }
} else if (trimmedEnv) {
  resolvedBase = trimBase(trimmedEnv);
} else if (isLocalhost) {
  resolvedBase = 'http://localhost:3001';
} else {
  resolvedBase = 'https://wms-aksh-backend-production.up.railway.app';
}

export const API_BASE_URL = resolvedBase;

/** Full URL for raw fetch (e.g. blob downloads) — same rules as apiRequest base. */
export function apiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (normalizedPath.startsWith('http')) return normalizedPath;
  const base = trimBase(API_BASE_URL);
  return `${base}${normalizedPath}`;
}

/**
 * Auth token get karke headers return karta hai (Bearer token)
 */
export function getAuthHeaders(token, isFormData = false) {
  const headers = {};
  if (!isFormData) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

/**
 * API request helper - auth header automatically add
 */
export async function apiRequest(path, options = {}, token = null) {
  // Normalize path
  let normalizedPath = path.startsWith('/') ? path : `/${path}`;
  
  const base = trimBase(API_BASE_URL);
  const url = normalizedPath.startsWith('http') ? normalizedPath : `${base}${normalizedPath}`;
  
  const isFormData = options.body instanceof FormData;
  const headers = getAuthHeaders(token, isFormData);
  if (options.headers) {
    Object.assign(headers, options.headers);
    if (isFormData) delete headers['Content-Type'];
  }
  
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  
  if (data != null && typeof data === 'object' && ('data' in data || 'success' in data || 'message' in data)) return data;
  return { data };
}

/**
 * Shorthand API object for cleaner service calls
 */
export const api = {
    get: (url, token) => apiRequest(url, { method: 'GET' }, token),
    post: (url, body, token) => apiRequest(url, { method: 'POST', body: JSON.stringify(body) }, token),
    put: (url, body, token) => apiRequest(url, { method: 'PUT', body: JSON.stringify(body) }, token),
    delete: (url, token) => apiRequest(url, { method: 'DELETE' }, token),
};

/**
 * Robust file download helper for blobs
 */
export async function downloadFile(url, filename, token) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      if (res.status === 401) throw new Error('Session expired. Please login again.');
      throw new Error(`Server error: ${res.status}`);
    }

    const blob = await res.blob();
    if (blob.size === 0) throw new Error('Received empty file from server.');

    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    
    // Cleanup
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    }, 1000); // 1s is enough to trigger the browser's save dialog
    return true;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') throw new Error('Download timed out after 30 seconds.');
    console.error('Download helper error:', err);
    throw err;
  }
}

export default { API_BASE_URL, apiUrl, getAuthHeaders, apiRequest, api, downloadFile };
