import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { formatPercentage } from '../../utils/format.js';

function AttendanceTooltip({ active, payload, threshold }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const hasClasses = item.percentage !== null && item.percentage !== undefined;
  return (
    <div className="cb-float rounded-2xl px-3 py-2 text-xs text-[var(--cb-text)]">
      <p className="font-semibold">
        {item.code} — {item.name}
      </p>
      <p className="cb-muted mt-1">
        Attendance:{' '}
        <span
          className="font-semibold"
          style={{
            color: hasClasses
              ? item.belowThreshold
                ? 'var(--cb-warn)'
                : 'var(--cb-up)'
              : 'var(--cb-faint)',
          }}
        >
          {formatPercentage(item.percentage)}
        </span>
      </p>
      <p className="cb-faint">
        Present: {item.present} · Absent: {item.absent} · Excused: {item.excused}
      </p>
      <p className="cb-faint">Threshold: {threshold}%</p>
    </div>
  );
}

export function AttendanceChart({ subjects = [], threshold = 75, height = 250 }) {
  const data = subjects.map((s) => ({
    ...s,
    chartValue: s.percentage === null || s.percentage === undefined ? 0 : s.percentage,
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center rounded-2xl border border-dashed border-[var(--cb-line-2)] text-xs text-[var(--cb-faint)]">
        Add subjects and mark attendance to see the chart.
      </div>
    );
  }

  return (
    <div className="w-full" style={{ height }} aria-label="Attendance percentage by subject chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--cb-line)" vertical={false} />
          <XAxis
            dataKey="code"
            tick={{ fill: 'var(--cb-faint)', fontSize: 12 }}
            axisLine={{ stroke: 'var(--cb-line-2)' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: 'var(--cb-faint)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<AttendanceTooltip threshold={threshold} />}
            cursor={{ fill: 'var(--cb-well)' }}
          />
          <ReferenceLine
            y={threshold}
            stroke="var(--cb-c4)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            label={{
              value: `Min ${threshold}%`,
              position: 'insideTopRight',
              fill: 'var(--cb-c4)',
              fontSize: 11,
            }}
          />
          <Bar dataKey="chartValue" radius={[10, 10, 0, 0]} maxBarSize={42}>
            {data.map((entry) => {
              const fill =
                entry.percentage === null || entry.percentage === undefined
                  ? 'var(--cb-line-2)'
                  : entry.belowThreshold
                    ? 'var(--cb-c4)'
                    : 'var(--cb-c1)';
              return <Cell key={entry.subjectId || entry.code} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
