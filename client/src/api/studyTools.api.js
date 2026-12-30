import { ApiError, apiClient } from './client.js';

function parseFilenameFromHeader(disposition, fallbackFilename) {
  if (!disposition) return fallbackFilename;
  const match = disposition.match(/filename="?([^";\n]+)"?/i);
  return match?.[1]?.trim() || fallbackFilename;
}

export async function downloadAuthenticatedFile(path, { params, fallbackFilename = 'download' } = {}) {
  const response = await apiClient.get(path, { params, raw: true });
  if (!response.ok) {
    const isJson = response.headers?.get?.('content-type')?.includes('application/json');
    const payload = isJson ? await response.json().catch(() => null) : null;
    const err = payload?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'HTTP_ERROR',
      err.message || `Export failed with status ${response.status}`,
      err.details || [],
      err.requestId || null,
    );
  }

  const blob = await response.blob();
  const filename = parseFilenameFromHeader(
    response.headers?.get?.('content-disposition'),
    fallbackFilename,
  );

  if (typeof window !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { blob, filename };
}

export const studyToolsApi = {
  // Past Papers
  listPastPapers: (params = {}, signal) => apiClient.get('/past-papers', { params, signal }),
  uploadPastPaper: (formData) => apiClient.upload('/past-papers', formData),
  analyzePastPapers: (payload) => apiClient.post('/past-papers/analyze', payload),
  deletePastPaper: (id) => apiClient.delete(`/past-papers/${id}`),

  // Mock Tests
  createMockTest: (payload) => apiClient.post('/mock-tests', payload),
  listMockTests: (params = {}, signal) => apiClient.get('/mock-tests', { params, signal }),
  getMockTest: (id, signal) => apiClient.get(`/mock-tests/${id}`, { signal }),
  saveMockAnswers: (id, answers) => apiClient.patch(`/mock-tests/${id}/answers`, { answers }),
  submitMockTest: (id, answers) =>
    apiClient.post(
      `/mock-tests/${id}/submit`,
      Array.isArray(answers) && answers.length > 0 ? { answers } : {},
    ),

  // Authenticated Exports
  exportSummaryPdf: (id, fallbackFilename = 'summary.pdf') =>
    downloadAuthenticatedFile(`/exports/summaries/${id}/pdf`, { fallbackFilename }),
  exportFlashcardsPdf: (documentId) =>
    downloadAuthenticatedFile('/exports/flashcards/pdf', {
      params: documentId ? { documentId } : undefined,
      fallbackFilename: 'campusos_flashcards.pdf',
    }),
  exportCalendarIcs: () =>
    downloadAuthenticatedFile('/exports/calendar.ics', {
      fallbackFilename: 'campusos_calendar.ics',
    }),
};

export default studyToolsApi;
