const BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

let tokenProvider = async () => null;

export function setTokenProvider(fn) {
  tokenProvider = typeof fn === 'function' ? fn : async () => null;
}

export class ApiError extends Error {
  constructor(status, code, message, details = [], requestId = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, headers = {}, params, signal, raw = false } = options;

  let url = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (params && typeof params === 'object') {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        search.set(k, String(v));
      }
    }
    const qs = search.toString();
    if (qs) url += `?${qs}`;
  }

  const finalHeaders = {
    'X-CampusOS-Client': '2',
    ...headers,
  };
  const token = await tokenProvider();
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  let finalBody = body;
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
    finalBody = JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: finalBody,
    cache: 'no-store',
    signal,
  });

  if (raw) return response;

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const err = payload?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'HTTP_ERROR',
      err.message || `Request failed with status ${response.status}`,
      err.details || [],
      err.requestId || response.headers.get('x-request-id'),
    );
  }

  return payload;
}

export const apiClient = {
  get: (path, options = {}) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options = {}) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options = {}) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options = {}) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options = {}) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, formData, options = {}) =>
    request(path, { ...options, method: 'POST', body: formData }),
  baseUrl: BASE_URL,
};

export default apiClient;
