import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useProfileQuery, useUpdateProfileMutation } from '../hooks/useProfile.js';
import { formatDateTime, getAvailableTimezones, DEFAULT_TIMEZONE } from '../utils/date.js';
import { extractErrorMessage } from '../utils/format.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { SubjectManager } from '../components/subjects/SubjectManager.jsx';
import { CorbelPalettePicker, CorbelSegmented } from '../components/ui/corbel.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

export function SettingsPage() {
  const { user, profile: contextProfile } = useAuth();
  const { theme, palette, setTheme, setPalette } = useTheme();
  const { toast } = useToast();
  const { data: fetchedProfile, isLoading, error, refetch } = useProfileQuery();
  const updateProfile = useUpdateProfileMutation();

  const profile = fetchedProfile || contextProfile;
  const timezones = useMemo(() => getAvailableTimezones(), []);

  const [name, setName] = useState('');
  const [course, setCourse] = useState('');
  const [semester, setSemester] = useState('');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [attendanceThreshold, setAttendanceThreshold] = useState('75');
  const [useGeneralFallback, setUseGeneralFallback] = useState(true);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setCourse(profile.course || '');
      setSemester(profile.semester || '');
      setTimezone(profile.timezone || DEFAULT_TIMEZONE);
      setAttendanceThreshold(String(profile.attendanceThreshold ?? 75));
      setUseGeneralFallback(profile.useGeneralFallback !== false);
    }
  }, [profile]);

  const previewTime = useMemo(() => {
    try {
      return formatDateTime(new Date().toISOString(), timezone);
    } catch {
      return '—';
    }
  }, [timezone]);

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Display name is required.');
      return;
    }
    const threshold = Number(attendanceThreshold);
    if (Number.isNaN(threshold) || threshold < 1 || threshold > 100) {
      setFormError('Attendance threshold must be between 1 and 100.');
      return;
    }

    try {
      await updateProfile.mutateAsync({
        name: trimmedName,
        course: course.trim(),
        semester: semester.trim(),
        timezone,
        attendanceThreshold: Math.round(threshold),
        useGeneralFallback,
      });
      toast.success('Settings saved.');
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to save settings.'));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Profile & Preferences"
          subtitle="Manage your student details, display timezone, and attendance warning target."
        />
        <div className="p-5">
          {isLoading && !profile ? (
            <LoadingSkeleton rows={4} />
          ) : error && !profile ? (
            <ErrorState title="Could not load profile" error={error} onRetry={refetch} />
          ) : (
            <form onSubmit={handleSubmit} className="max-w-2xl space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name" htmlFor="settings-name" required>
                  <Input
                    id="settings-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    required
                  />
                </Field>
                <Field label="Email" htmlFor="settings-email" hint="Managed by your login provider.">
                  <Input
                    id="settings-email"
                    value={profile?.email || user?.email || ''}
                    disabled
                    readOnly
                  />
                </Field>
                <Field label="Course / Program" htmlFor="settings-course">
                  <Input
                    id="settings-course"
                    placeholder="e.g. B.Tech Computer Science"
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    maxLength={120}
                  />
                </Field>
                <Field label="Semester" htmlFor="settings-semester">
                  <Input
                    id="settings-semester"
                    placeholder="e.g. Fall 2026 / Sem 5"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    maxLength={40}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Display Timezone"
                  htmlFor="settings-timezone"
                  hint={`Current time preview: ${previewTime}`}
                >
                  <Select
                    id="settings-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  >
                    {timezones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Attendance Warning Threshold (%)"
                  htmlFor="settings-threshold"
                  hint="Subjects below this percentage show a warning badge."
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      aria-label="Attendance warning threshold slider"
                      min={1}
                      max={100}
                      value={Number(attendanceThreshold) || 75}
                      onChange={(e) => setAttendanceThreshold(e.target.value)}
                      className="min-w-0 flex-1 accent-[#3b82f6]"
                    />
                    <Input
                      id="settings-threshold"
                      type="number"
                      min={1}
                      max={100}
                      className="w-20 text-center"
                      value={attendanceThreshold}
                      onChange={(e) => setAttendanceThreshold(e.target.value)}
                    />
                  </div>
                </Field>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-700/40 bg-[#0b1120]/50 px-4 py-3 text-sm text-slate-200">
                <div>
                  <p className="font-medium text-white">
                    Use general AI when notes don&apos;t have the answer
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    When enabled, PDF chat falls back to general model knowledge (clearly labelled
                    and without page citations) if your notes do not cover a question.
                  </p>
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={useGeneralFallback}
                  checked={useGeneralFallback}
                  onChange={(e) => setUseGeneralFallback(e.target.checked)}
                  className="h-4 w-4 shrink-0 cursor-pointer accent-[#8b5cf6]"
                />
              </label>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                >
                  {formError}
                </p>
              )}

              <div className="pt-1">
                <Button type="submit" loading={updateProfile.isPending}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save Preferences
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Appearance"
          subtitle="Choose light or dark mode and your Corbel workspace colour palette (Ocean, Sage, Pastel, or Mono)."
        />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">Theme</p>
              <p className="text-xs text-slate-400">Applies immediately across this device.</p>
            </div>
            <CorbelSegmented
              label="Theme mode"
              items={[
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
              ]}
              value={theme}
              onChange={(next) =>
                setTheme(
                  next,
                  document.activeElement instanceof HTMLElement ? document.activeElement : null,
                )
              }
            />
          </div>
          <div className="border-t border-slate-700/40 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p id="cb-palette-label" className="text-sm font-semibold text-white">
                  Palette
                </p>
                <p className="text-xs text-slate-400">
                  Switch between Ocean, Sage, Pastel, and Mono accents.
                </p>
              </div>
              <CorbelPalettePicker value={palette} onChange={setPalette} />
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <SubjectManager />
      </Card>
    </div>
  );
}
