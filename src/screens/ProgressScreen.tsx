import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import {
  buildPeriodSummary,
  computeCompletionRate,
} from '../logic/progression';
import { exportDoctorCsv, exportDoctorPdf } from '../services/exportService';
import { DualAxisTrendChart, MultiLineChart, WorkoutHeatmap } from '../components/TrendCharts';
import { AppButton, Badge, Card } from '../components/ui';

export const ProgressScreen: React.FC = () => {
  const { theme } = useTheme();
  const {
    progress,
    gateStatus,
    workoutLogs,
    dailyCheckIns,
    streak,
    today,
    openCheckInModal,
  } = useApp();
  const [windowDays, setWindowDays] = useState<30 | 90 | 180>(30);
  const [exporting, setExporting] = useState(false);

  const summary = useMemo(
    () => buildPeriodSummary(workoutLogs, dailyCheckIns, today, windowDays),
    [workoutLogs, dailyCheckIns, today, windowDays]
  );

  const monthlyRate = useMemo(
    () => computeCompletionRate(workoutLogs, today, 30),
    [workoutLogs, today]
  );

  const chartDates = summary.checkIns.map((c) => c.date);
  const pelvicSeries = summary.checkIns.map((c) => c.pelvicPain);
  const buttockSeries = summary.checkIns.map((c) => c.buttockPain);
  const libidoSeries = summary.checkIns.map((c) => c.libidoLevel);
  const comfortSeries = summary.checkIns.map((c) => c.ejaculatoryComfort);

  const handlePdfExport = async () => {
    setExporting(true);
    try {
      await exportDoctorPdf(workoutLogs, dailyCheckIns, progress, today, windowDays);
    } catch (e) {
      Alert.alert('Export Error', e instanceof Error ? e.message : 'Unable to export PDF report.');
    } finally {
      setExporting(false);
    }
  };

  const handleCsvExport = async () => {
    setExporting(true);
    try {
      await exportDoctorCsv(workoutLogs, dailyCheckIns, today, windowDays);
    } catch (e) {
      Alert.alert('Export Error', e instanceof Error ? e.message : 'Unable to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.kicker, { color: theme.colors.textMuted }]}>
              ANALYTICS & INSIGHTS
            </Text>
            <Text style={[styles.title, { color: theme.colors.text }]}>Progress</Text>
          </View>
          <AppButton label="Log Today" size="sm" onPress={() => openCheckInModal()} />
        </View>

        {/* Top KPI Grid */}
        <View style={styles.kpiRow}>
          <Card tone="sage" style={styles.kpiCard}>
            <Text style={[styles.kpiVal, { color: theme.colors.primary }]}>
              W{progress.currentWeek}
            </Text>
            <Text style={[styles.kpiLabel, { color: theme.colors.textSecondary }]}>
              Phase {progress.currentPhase} / 24 wks
            </Text>
          </Card>
          <Card tone="surface" style={styles.kpiCard}>
            <Text style={[styles.kpiVal, { color: theme.colors.text }]}>{streak}d</Text>
            <Text style={[styles.kpiLabel, { color: theme.colors.textMuted }]}>Current Streak</Text>
          </Card>
          <Card tone="surface" style={styles.kpiCard}>
            <Text style={[styles.kpiVal, { color: theme.colors.text }]}>{monthlyRate}%</Text>
            <Text style={[styles.kpiLabel, { color: theme.colors.textMuted }]}>30-Day Rate</Text>
          </Card>
        </View>

        {/* Phase 3 Safety Gate Status */}
        <Card tone={gateStatus.unlocked ? 'sage' : 'accent'} style={{ marginBottom: 14 }}>
          <View style={styles.gateRow}>
            <Ionicons
              name={gateStatus.unlocked ? 'checkmark-circle' : 'lock-closed'}
              size={22}
              color={gateStatus.unlocked ? theme.colors.success : theme.colors.arrow}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.gateTitle, { color: theme.colors.text }]}>
                Phase 3 Coordination Gate:{' '}
                {gateStatus.unlocked ? 'Unlocked' : 'Locked for Safety'}
              </Text>
              <Text style={[styles.gateText, { color: theme.colors.textSecondary }]}>
                {gateStatus.summaryText}
              </Text>
            </View>
          </View>
        </Card>

        {/* 12-Week Calendar Heatmap */}
        <WorkoutHeatmap logs={workoutLogs} checkIns={dailyCheckIns} today={today} />

        {/* Range Switcher (30 / 90 / 180 days) */}
        <View style={styles.rangeRow}>
          {([30, 90, 180] as const).map((d) => {
            const active = windowDays === d;
            return (
              <Pressable
                key={d}
                onPress={() => setWindowDays(d)}
                style={[
                  styles.rangeBtn,
                  {
                    backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontWeight: '700',
                    fontSize: 13,
                    color: active ? theme.colors.textOnPrimary : theme.colors.textSecondary,
                  }}
                >
                  {d} Days
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Period Averages Summary */}
        <Card tone="soft" style={{ marginBottom: 14 }}>
          <View style={styles.avgGrid}>
            <View style={styles.avgItem}>
              <Text style={[styles.avgNum, { color: theme.colors.chartPain }]}>
                {summary.avgPelvicPain ?? '—'}
              </Text>
              <Text style={[styles.avgLbl, { color: theme.colors.textMuted }]}>Avg Pelvic Pain</Text>
            </View>
            <View style={styles.avgItem}>
              <Text style={[styles.avgNum, { color: theme.colors.chartButtock }]}>
                {summary.avgButtockPain ?? '—'}
              </Text>
              <Text style={[styles.avgLbl, { color: theme.colors.textMuted }]}>Avg Buttock</Text>
            </View>
            <View style={styles.avgItem}>
              <Text style={[styles.avgNum, { color: theme.colors.primary }]}>
                {summary.avgLibido ?? '—'}
              </Text>
              <Text style={[styles.avgLbl, { color: theme.colors.textMuted }]}>Avg Libido</Text>
            </View>
            <View style={styles.avgItem}>
              <Text style={[styles.avgNum, { color: theme.colors.text }]}>
                {summary.flareUpDays}
              </Text>
              <Text style={[styles.avgLbl, { color: theme.colors.textMuted }]}>Flare Days</Text>
            </View>
          </View>
        </Card>

        {/* Pain vs. Function Dual-Trend Chart */}
        <DualAxisTrendChart
          title="Pain vs. Function Dual-Trend"
          subtitle={`Last ${windowDays} days • Peak Pain (L: 0–10) vs Libido & Comfort (R: 1–5)`}
          dates={chartDates}
          pelvicPain={pelvicSeries}
          buttockPain={buttockSeries}
          libido={libidoSeries}
          comfort={comfortSeries}
        />

        {/* Trend Charts */}
        <MultiLineChart
          title="Pain & Post-Ejaculation Trend"
          subtitle={`Last ${windowDays} days • Lower is better (0–10)`}
          dates={chartDates}
          maxVal={10}
          series={[
            { label: 'Pelvic Pain', color: theme.colors.chartPain, values: pelvicSeries },
            { label: 'Buttock Pain', color: theme.colors.chartButtock, values: buttockSeries },
          ]}
        />

        <MultiLineChart
          title="Libido & Ejaculatory Comfort"
          subtitle={`Last ${windowDays} days • Higher is better (1–5)`}
          dates={chartDates}
          maxVal={5}
          series={[
            { label: 'Libido', color: theme.colors.chartLibido, values: libidoSeries },
            { label: 'Comfort', color: theme.colors.chartComfort, values: comfortSeries },
          ]}
        />

        {/* Doctor Visit Summary Export */}
        <Card tone="surface" style={{ marginTop: 4 }}>
          <View style={styles.exportHeader}>
            <Badge label="UROLOGIST / PT EXPORT" tone="sage" />
            <Text style={[styles.exportTitle, { color: theme.colors.text }]}>
              Doctor Visit Summary ({windowDays}d)
            </Text>
            <Text style={[styles.exportSub, { color: theme.colors.textSecondary }]}>
              Generates a clean offline PDF or CSV summarizing adherence, pain averages, flare-up
              triggers, walking minutes, and symptom progression.
            </Text>
          </View>
          <View style={styles.exportBtns}>
            <AppButton
              label={exporting ? 'Generating...' : 'Export PDF'}
              onPress={handlePdfExport}
              disabled={exporting}
              icon={<Ionicons name="document-text-outline" size={18} color={theme.colors.textOnPrimary} />}
              style={{ flex: 1 }}
            />
            <AppButton
              label="Export CSV"
              variant="secondary"
              onPress={handleCsvExport}
              disabled={exporting}
              icon={<Ionicons name="grid-outline" size={18} color={theme.colors.primary} />}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 34 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 2 },
  kpiRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  kpiCard: { flex: 1, padding: 14, alignItems: 'center' },
  kpiVal: { fontSize: 22, fontWeight: '800' },
  kpiLabel: { fontSize: 11, fontWeight: '600', marginTop: 3, textAlign: 'center' },
  gateRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  gateTitle: { fontSize: 14, fontWeight: '700' },
  gateText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  rangeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  avgGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  avgItem: { flex: 1, alignItems: 'center' },
  avgNum: { fontSize: 20, fontWeight: '800' },
  avgLbl: { fontSize: 11, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  exportHeader: { marginBottom: 14 },
  exportTitle: { fontSize: 18, fontWeight: '800', marginTop: 8 },
  exportSub: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  exportBtns: { flexDirection: 'row', gap: 10 },
});
