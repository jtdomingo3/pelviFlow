import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { DailyCheckIn, WorkoutLog } from '../types';
import { addDays } from '../logic/progression';

interface LineChartSeries {
  label: string;
  color: string;
  values: (number | null)[];
}

interface MultiLineChartProps {
  title: string;
  subtitle?: string;
  dates: string[];
  series: LineChartSeries[];
  maxVal: number;
  unit?: string;
  height?: number;
}

export const MultiLineChart: React.FC<MultiLineChartProps> = ({
  title,
  subtitle,
  dates,
  series,
  maxVal,
  unit = '',
  height = 172,
}) => {
  const { theme } = useTheme();
  const width = 320;
  const padL = 28;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const hasData = series.some((s) => s.values.some((v) => v !== null));

  const xFor = (idx: number) =>
    dates.length <= 1 ? padL + plotW / 2 : padL + (idx / (dates.length - 1)) * plotW;
  const yFor = (val: number) => padT + plotH - (Math.max(0, Math.min(maxVal, val)) / maxVal) * plotH;

  const gridTicks = [0, Math.round(maxVal / 2), maxVal];

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sub, { color: theme.colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>

      {!hasData ? (
        <View style={[styles.emptyBox, { backgroundColor: theme.colors.surfaceSoft }]}>
          <Text style={[styles.emptyText, { color: theme.colors.textMuted }]}>
            Log daily check-ins to visualize your multi-week trend curve here.
          </Text>
        </View>
      ) : (
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          {gridTicks.map((t) => (
            <React.Fragment key={`tick-${t}`}>
              <Line
                x1={padL}
                y1={yFor(t)}
                x2={width - padR}
                y2={yFor(t)}
                stroke={theme.colors.border}
                strokeWidth="1"
                strokeDasharray={t === 0 ? undefined : '4 4'}
              />
              <SvgText
                x={padL - 6}
                y={yFor(t) + 3.5}
                fill={theme.colors.textMuted}
                fontSize="9"
                textAnchor="end"
              >
                {t}
              </SvgText>
            </React.Fragment>
          ))}

          {series.map((s) => {
            const pts: { x: number; y: number; v: number }[] = [];
            s.values.forEach((v, i) => {
              if (v !== null) pts.push({ x: xFor(i), y: yFor(v), v });
            });
            if (pts.length === 0) return null;
            const polylineStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
            const areaD =
              pts.length > 1
                ? `M ${pts[0].x} ${yFor(0)} ` +
                  pts.map((p) => `L ${p.x} ${p.y}`).join(' ') +
                  ` L ${pts[pts.length - 1].x} ${yFor(0)} Z`
                : '';

            return (
              <React.Fragment key={s.label}>
                {areaD ? <Path d={areaD} fill={s.color} opacity={0.08} /> : null}
                {pts.length > 1 ? (
                  <Polyline
                    points={polylineStr}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : null}
                {pts.length <= 24 &&
                  pts.map((p, i) => (
                    <Circle key={i} cx={p.x} cy={p.y} r="3" fill={s.color} />
                  ))}
              </React.Fragment>
            );
          })}

          {/* X-axis start/mid/end dates */}
          {dates.length > 0 && (
            <>
              <SvgText x={padL} y={height - 6} fill={theme.colors.textMuted} fontSize="9" textAnchor="start">
                {dates[0].slice(5)}
              </SvgText>
              {dates.length > 2 && (
                <SvgText
                  x={padL + plotW / 2}
                  y={height - 6}
                  fill={theme.colors.textMuted}
                  fontSize="9"
                  textAnchor="middle"
                >
                  {dates[Math.floor(dates.length / 2)].slice(5)}
                </SvgText>
              )}
              <SvgText
                x={width - padR}
                y={height - 6}
                fill={theme.colors.textMuted}
                fontSize="9"
                textAnchor="end"
              >
                {dates[dates.length - 1].slice(5)}
              </SvgText>
            </>
          )}
        </Svg>
      )}

      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: s.color }]} />
            <Text style={[styles.legendText, { color: theme.colors.textSecondary }]}>
              {s.label}
              {unit ? ` (${unit})` : ''}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

/**
 * Dual-axis Pain vs. Function trend chart:
 * Left axis (0-10) plots Pelvic/Buttock peak pain (lower is better).
 * Right axis (1-5) plots Libido & Ejaculatory Comfort (higher is better).
 */
export const DualAxisTrendChart: React.FC<{
  title: string;
  subtitle?: string;
  dates: string[];
  pelvicPain: number[];
  buttockPain: number[];
  libido: number[];
  comfort: (number | null)[];
  height?: number;
}> = ({ title, subtitle, dates, pelvicPain, buttockPain, libido, comfort, height = 192 }) => {
  const { theme } = useTheme();
  const width = 320;
  const padL = 28;
  const padR = 26;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const hasData = dates.length > 0;
  const xFor = (idx: number) =>
    dates.length <= 1 ? padL + plotW / 2 : padL + (idx / (dates.length - 1)) * plotW;
  const yPain = (val: number) => padT + plotH - (Math.max(0, Math.min(10, val)) / 10) * plotH;
  const yFunc = (val: number) => padT + plotH - ((Math.max(1, Math.min(5, val)) - 1) / 4) * plotH;

  const peakPain = pelvicPain.map((p, i) => Math.max(p, buttockPain[i] ?? 0));
  const painPts = peakPain.map((v, i) => ({ x: xFor(i), y: yPain(v) }));
  const libidoPts = libido.map((v, i) => ({ x: xFor(i), y: yFunc(v) }));
  const comfortPts: { x: number; y: number }[] = [];
  comfort.forEach((v, i) => {
    if (v !== null && v !== undefined) comfortPts.push({ x: xFor(i), y: yFunc(v) });
  });

  const toPointsStr = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sub, { color: theme.colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>

      {!hasData ? (
        <View style={[styles.emptyBox, { backgroundColor: theme.colors.surfaceSoft }]}>
          <Text style={[styles.emptyText, { color: theme.colors.textMuted }]}>
            Log daily check-ins to compare pain drop against libido and ejaculatory comfort.
          </Text>
        </View>
      ) : (
        <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
          {/* Horizontal grid ticks aligned for both axes */}
          {[0, 0.5, 1].map((frac) => {
            const y = padT + plotH - frac * plotH;
            const leftVal = Math.round(frac * 10);
            const rightVal = (1 + frac * 4).toFixed(0);
            return (
              <React.Fragment key={`dual-tick-${frac}`}>
                <Line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={theme.colors.border}
                  strokeWidth="1"
                  strokeDasharray={frac === 0 ? undefined : '4 4'}
                />
                <SvgText
                  x={padL - 5}
                  y={y + 3.5}
                  fill={theme.colors.chartPain}
                  fontSize="9"
                  textAnchor="end"
                >
                  {leftVal}
                </SvgText>
                <SvgText
                  x={width - padR + 5}
                  y={y + 3.5}
                  fill={theme.colors.chartLibido}
                  fontSize="9"
                  textAnchor="start"
                >
                  {rightVal}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Shaded area under Peak Pain */}
          {painPts.length > 1 && (
            <Path
              d={`M ${painPts[0].x} ${yPain(0)} ${painPts.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${painPts[painPts.length - 1].x} ${yPain(0)} Z`}
              fill={theme.colors.chartPain}
              opacity={0.09}
            />
          )}

          {/* Peak Pain curve (solid terracotta) */}
          {painPts.length > 1 ? (
            <Polyline
              points={toPointsStr(painPts)}
              fill="none"
              stroke={theme.colors.chartPain}
              strokeWidth="2.6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {painPts.length <= 24 &&
            painPts.map((p, i) => (
              <Circle key={`pp-${i}`} cx={p.x} cy={p.y} r="3" fill={theme.colors.chartPain} />
            ))}

          {/* Libido curve (solid forest/mint) */}
          {libidoPts.length > 1 ? (
            <Polyline
              points={toPointsStr(libidoPts)}
              fill="none"
              stroke={theme.colors.chartLibido}
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {libidoPts.length <= 24 &&
            libidoPts.map((p, i) => (
              <Circle key={`lb-${i}`} cx={p.x} cy={p.y} r="2.8" fill={theme.colors.chartLibido} />
            ))}

          {/* Ejaculatory Comfort curve (dashed amber) */}
          {comfortPts.length > 1 ? (
            <Polyline
              points={toPointsStr(comfortPts)}
              fill="none"
              stroke={theme.colors.accent}
              strokeWidth="2.2"
              strokeDasharray="5 3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {comfortPts.length <= 24 &&
            comfortPts.map((p, i) => (
              <Circle key={`cf-${i}`} cx={p.x} cy={p.y} r="2.8" fill={theme.colors.accent} />
            ))}

          {/* X-axis dates */}
          <SvgText x={padL} y={height - 6} fill={theme.colors.textMuted} fontSize="9" textAnchor="start">
            {dates[0].slice(5)}
          </SvgText>
          {dates.length > 2 && (
            <SvgText
              x={padL + plotW / 2}
              y={height - 6}
              fill={theme.colors.textMuted}
              fontSize="9"
              textAnchor="middle"
            >
              {dates[Math.floor(dates.length / 2)].slice(5)}
            </SvgText>
          )}
          <SvgText
            x={width - padR}
            y={height - 6}
            fill={theme.colors.textMuted}
            fontSize="9"
            textAnchor="end"
          >
            {dates[dates.length - 1].slice(5)}
          </SvgText>
        </Svg>
      )}

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.chartPain }]} />
          <Text style={[styles.legendText, { color: theme.colors.textSecondary }]}>
            Peak Pain (0–10 L)
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.chartLibido }]} />
          <Text style={[styles.legendText, { color: theme.colors.textSecondary }]}>
            Libido (1–5 R)
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.accent }]} />
          <Text style={[styles.legendText, { color: theme.colors.textSecondary }]}>
            Comfort (1–5 R, dashed)
          </Text>
        </View>
      </View>
    </View>
  );
};

/**
 * 12-week compact workout adherence heatmap calendar.
 */
export const WorkoutHeatmap: React.FC<{
  logs: WorkoutLog[];
  checkIns: DailyCheckIn[];
  today: string;
}> = ({ logs, checkIns, today }) => {
  const { theme } = useTheme();
  const cols = 12; // 12 weeks
  const rows = 7; // days per week
  const totalDays = cols * rows;
  const start = addDays(today, -(totalDays - 1));

  const logCounts = new Map<string, number>();
  for (const l of logs) {
    logCounts.set(l.date, (logCounts.get(l.date) || 0) + 1);
  }
  const flareSet = new Set(
    checkIns.filter((c) => Math.max(c.pelvicPain, c.buttockPain) >= 5).map((c) => c.date)
  );

  const cell = 18;
  const gap = 5;
  const width = cols * (cell + gap);
  const height = rows * (cell + gap);

  const cells: React.ReactNode[] = [];
  for (let i = 0; i < totalDays; i++) {
    const date = addDays(start, i);
    const col = Math.floor(i / 7);
    const row = i % 7;
    const count = logCounts.get(date) || 0;
    const isFlare = flareSet.has(date);

    let fill = theme.colors.surfaceSoft;
    if (count > 0 && isFlare) fill = theme.colors.accent;
    else if (count >= 2) fill = theme.colors.primary;
    else if (count === 1) fill = theme.isDark ? '#40916C' : '#52B788';
    else if (isFlare) fill = theme.colors.flare;

    cells.push(
      <Rect
        key={date}
        x={col * (cell + gap)}
        y={row * (cell + gap)}
        width={cell}
        height={cell}
        rx="4"
        fill={fill}
        stroke={date === today ? theme.colors.text : 'none'}
        strokeWidth={date === today ? 1.5 : 0}
      />
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
        },
      ]}
    >
      <Text style={[styles.title, { color: theme.colors.text, marginBottom: 4 }]}>
        12-Week Consistency Heatmap
      </Text>
      <Text style={[styles.sub, { color: theme.colors.textMuted, marginBottom: 12 }]}>
        Each column is one week • Outlined tile is today
      </Text>
      <Svg width="100%" height={162} viewBox={`0 0 ${width} ${height}`}>
        {cells}
      </Svg>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.colors.surfaceSoft }]} />
          <Text style={[styles.legendText, { color: theme.colors.textMuted }]}>Rest</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: '#52B788' }]} />
          <Text style={[styles.legendText, { color: theme.colors.textMuted }]}>Done</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.colors.primary }]} />
          <Text style={[styles.legendText, { color: theme.colors.textMuted }]}>2+ Sessions</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: theme.colors.flare }]} />
          <Text style={[styles.legendText, { color: theme.colors.textMuted }]}>Flare ≥5</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  header: {
    marginBottom: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  sub: {
    fontSize: 12,
    marginTop: 2,
  },
  emptyBox: {
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  swatch: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
