import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { formatDuration } from '../../utils/format.js';

function StudyTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="cb-float rounded-2xl px-3 py-2 text-xs text-[var(--cb-text)]">
      <p className="font-semibold">{row.label}</p>
      <p className="mt-1" style={{ color: 'var(--cb-c1)' }}>
        Completed: {formatDuration(row.completed)}
      </p>
      <p style={{ color: 'var(--cb-c2)' }}>Planned: {formatDuration(row.planned)}</p>
    </div>
  );
}

export function StudyMinutesChart({ data = [], height = 220 }) {
  if (data.length === 0) {
    return (
      <div className="flex h-[180px] items-center justify-center rounded-2xl border border-dashed border-[var(--cb-line-2)] text-xs text-[var(--cb-faint)]">
        No study session data yet.
      </div>
    );
  }

  return (
    <div className="w-full" style={{ height }} aria-label="Study minutes chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--cb-line)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: 'var(--cb-faint)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--cb-line-2)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: 'var(--cb-faint)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${v}m`}
          />
          <Tooltip content={<StudyTooltip />} cursor={{ fill: 'var(--cb-well)' }} />
          <Bar
            dataKey="completed"
            name="Completed"
            stackId="a"
            fill="var(--cb-c1)"
            radius={[0, 0, 0, 0]}
            maxBarSize={36}
          />
          <Bar
            dataKey="planned"
            name="Planned"
            stackId="a"
            fill="var(--cb-c2)"
            radius={[10, 10, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
