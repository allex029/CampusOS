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
    <div className="rounded-xl border border-slate-700/70 bg-[#0b1120] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{row.label}</p>
      <p className="mt-1 text-blue-300">Completed: {formatDuration(row.completed)}</p>
      <p className="text-violet-300">Planned: {formatDuration(row.planned)}</p>
    </div>
  );
}

export function StudyMinutesChart({ data = [], height = 220 }) {
  if (data.length === 0) {
    return (
      <div className="flex h-[180px] items-center justify-center rounded-xl border border-dashed border-slate-700/40 text-xs text-slate-400">
        No study session data yet.
      </div>
    );
  }

  return (
    <div className="w-full" style={{ height }} aria-label="Study minutes chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${v}m`}
          />
          <Tooltip content={<StudyTooltip />} cursor={{ fill: 'rgba(139,92,246,0.08)' }} />
          <Bar dataKey="completed" name="Completed" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} maxBarSize={36} />
          <Bar dataKey="planned" name="Planned" stackId="a" fill="#8b5cf6" radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
