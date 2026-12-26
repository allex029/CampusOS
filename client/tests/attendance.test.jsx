import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AttendancePage } from '../src/pages/AttendancePage.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    listSubjects: vi.fn(),
    getAttendanceSummary: vi.fn(),
    listAttendance: vi.fn(),
    createAttendance: vi.fn(),
    updateAttendance: vi.fn(),
    deleteAttendance: vi.fn(),
  },
}));

describe('AttendancePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    academicApi.listSubjects.mockResolvedValue({
      data: [
        { id: 's1', name: 'Linear Algebra', code: 'MA201', color: '#3b82f6' },
        { id: 's2', name: 'Compiler Design', code: 'CS401', color: '#8b5cf6' },
      ],
    });
    academicApi.listAttendance.mockResolvedValue({ data: [], pagination: { total: 0 } });
  });

  it('displays "—" with NO warning badge for zero-class subjects and warns below threshold', async () => {
    academicApi.getAttendanceSummary.mockResolvedValueOnce({
      data: {
        threshold: 75,
        overall: {
          totalClasses: 5,
          present: 3,
          absent: 2,
          excused: 1,
          percentage: 60,
          belowThreshold: true,
        },
        subjects: [
          {
            subjectId: 's1',
            name: 'Linear Algebra',
            code: 'MA201',
            color: '#3b82f6',
            totalClasses: 0,
            present: 0,
            absent: 0,
            excused: 1,
            percentage: null,
            belowThreshold: false,
            classesNeeded: 0,
          },
          {
            subjectId: 's2',
            name: 'Compiler Design',
            code: 'CS401',
            color: '#8b5cf6',
            totalClasses: 5,
            present: 3,
            absent: 2,
            excused: 0,
            percentage: 60,
            belowThreshold: true,
            classesNeeded: 3,
          },
        ],
      },
    });

    renderWithProviders(<AttendancePage />);

    // Zero-class subject shows dash and no counted classes
    expect(await screen.findByText('—')).toBeInTheDocument();
    expect(screen.getByText(/no counted classes yet/i)).toBeInTheDocument();

    // Only ONE below-threshold badge (for CS401, not MA201)
    const warnings = screen.getAllByText(/^below 75%$/i);
    expect(warnings).toHaveLength(1);
    expect(screen.getByText(/attend next 3 classes to reach 75%/i)).toBeInTheDocument();
  });

  it('quick-marks attendance with UTC midnight ISO date', async () => {
    const user = userEvent.setup();
    academicApi.getAttendanceSummary.mockResolvedValue({
      data: {
        threshold: 75,
        overall: { totalClasses: 0, present: 0, absent: 0, excused: 0, percentage: null, belowThreshold: false },
        subjects: [],
      },
    });
    academicApi.createAttendance.mockResolvedValueOnce({ data: { id: 'att1' } });

    renderWithProviders(<AttendancePage />);
    const dateInput = await screen.findByLabelText(/^date$/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-26');
    await user.click(screen.getByRole('button', { name: /^present$/i }));

    await waitFor(() => {
      expect(academicApi.createAttendance).toHaveBeenCalledWith({
        subjectId: 's1',
        date: '2026-12-26T00:00:00.000Z',
        sessionNumber: 1,
        status: 'present',
      });
    });
  });
});
