import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

interface BreathPacerProps {
  phase: 'inhale' | 'exhale';
  progress: number; // 0..1 within current phase
  label: string;
  inhaleSec: number;
  exhaleSec: number;
}

export const BreathPacer: React.FC<BreathPacerProps> = ({
  phase,
  progress,
  label,
  inhaleSec,
  exhaleSec,
}) => {
  const { theme } = useTheme();
  const fillFraction = phase === 'inhale' ? progress : 1 - progress;
  const clamped = Math.max(0.06, Math.min(1, fillFraction));
  const barColor = phase === 'inhale' ? theme.colors.accent : theme.colors.primary;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surfaceSoft,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.md,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.dotRow}>
          <View style={[styles.dot, { backgroundColor: barColor }]} />
          <Text style={[styles.label, { color: theme.colors.text }]}>{label}</Text>
        </View>
        <Text style={[styles.cadence, { color: theme.colors.textMuted }]}>
          {inhaleSec}s in / {exhaleSec}s out
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.colors.border }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(clamped * 100)}%`,
              backgroundColor: barColor,
            },
          ]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  cadence: {
    fontSize: 11,
    fontWeight: '600',
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
});
