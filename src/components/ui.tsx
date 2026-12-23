import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export const Card: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle;
  tone?: 'surface' | 'sage' | 'soft' | 'accent' | 'flare';
}> = ({ children, style, tone = 'surface' }) => {
  const { theme } = useTheme();
  const bg =
    tone === 'sage'
      ? theme.colors.surfaceSage
      : tone === 'soft'
      ? theme.colors.surfaceSoft
      : tone === 'accent'
      ? theme.colors.accentSoft
      : tone === 'flare'
      ? theme.colors.flareSoft
      : theme.colors.surface;

  const borderColor =
    tone === 'flare'
      ? theme.colors.flare
      : tone === 'accent'
      ? theme.colors.accent
      : theme.colors.border;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: bg,
          borderColor,
          borderRadius: theme.radius.lg,
          borderWidth: tone === 'surface' || tone === 'flare' || tone === 'accent' ? 1 : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const Badge: React.FC<{
  label: string;
  tone?: 'primary' | 'sage' | 'accent' | 'flare' | 'muted';
  style?: ViewStyle;
}> = ({ label, tone = 'sage', style }) => {
  const { theme } = useTheme();
  const bg =
    tone === 'primary'
      ? theme.colors.primary
      : tone === 'accent'
      ? theme.colors.accent
      : tone === 'flare'
      ? theme.colors.flare
      : tone === 'muted'
      ? theme.colors.surfaceSoft
      : theme.colors.surfaceSage;
  const fg =
    tone === 'primary'
      ? theme.colors.textOnPrimary
      : tone === 'accent'
      ? '#1E2923'
      : tone === 'flare'
      ? '#FFFFFF'
      : tone === 'muted'
      ? theme.colors.textSecondary
      : theme.isDark
      ? theme.colors.text
      : theme.colors.primary;

  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
};

export const AppButton: React.FC<{
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'accent' | 'flare';
  size?: 'md' | 'lg' | 'sm';
  icon?: React.ReactNode;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}> = ({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  style,
  textStyle,
}) => {
  const { theme } = useTheme();
  const bg =
    variant === 'primary'
      ? theme.colors.primary
      : variant === 'accent'
      ? theme.colors.accent
      : variant === 'flare'
      ? theme.colors.flare
      : variant === 'secondary'
      ? theme.colors.surfaceSage
      : 'transparent';
  const fg =
    variant === 'primary'
      ? theme.colors.textOnPrimary
      : variant === 'accent'
      ? '#1E2923'
      : variant === 'flare'
      ? '#FFFFFF'
      : variant === 'secondary'
      ? theme.isDark
        ? theme.colors.text
        : theme.colors.primary
      : theme.colors.text;

  const padV = size === 'lg' ? 16 : size === 'sm' ? 8 : 12;
  const padH = size === 'lg' ? 22 : size === 'sm' ? 12 : 16;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          paddingVertical: padV,
          paddingHorizontal: padH,
          borderRadius: theme.radius.full,
          borderWidth: variant === 'ghost' ? 1 : 0,
          borderColor: theme.colors.borderStrong,
          opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.buttonText,
          { color: fg, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16 : 15 },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
};

export const SteppedSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
  unit?: string;
  tone?: 'primary' | 'flare' | 'accent';
  helper?: string;
}> = ({ label, value, min, max, onChange, unit = '', tone = 'primary', helper }) => {
  const { theme } = useTheme();
  const values: number[] = [];
  for (let i = min; i <= max; i++) values.push(i);

  const activeColor =
    tone === 'flare'
      ? value >= 5
        ? theme.colors.flare
        : theme.colors.primary
      : tone === 'accent'
      ? theme.colors.accent
      : theme.colors.primary;

  return (
    <View style={styles.sliderBlock}>
      <View style={styles.sliderHeader}>
        <Text style={[styles.sliderLabel, { color: theme.colors.text }]}>{label}</Text>
        <Text style={[styles.sliderVal, { color: tone === 'flare' && value >= 5 ? theme.colors.flare : theme.colors.primary }]}>
          {value}
          {unit}
        </Text>
      </View>
      {helper ? (
        <Text style={[styles.sliderHelper, { color: theme.colors.textMuted }]}>{helper}</Text>
      ) : null}
      <View style={styles.stepRow}>
        {values.map((v) => {
          const selected = v === value;
          const active = v <= value;
          return (
            <Pressable
              key={v}
              onPress={() => onChange(v)}
              style={[
                styles.stepPill,
                {
                  backgroundColor: selected
                    ? activeColor
                    : active
                    ? theme.colors.surfaceSage
                    : theme.colors.surfaceSoft,
                  borderColor: selected ? activeColor : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.stepText,
                  {
                    color: selected
                      ? tone === 'accent'
                        ? '#1E2923'
                        : tone === 'flare' && value >= 5
                        ? '#FFFFFF'
                        : theme.colors.textOnPrimary
                      : theme.colors.textSecondary,
                    fontWeight: selected ? '700' : '600',
                  },
                ]}
              >
                {v}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: 16,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  sliderBlock: {
    marginBottom: 16,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sliderLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  sliderVal: {
    fontSize: 15,
    fontWeight: '700',
  },
  sliderHelper: {
    fontSize: 12,
    marginBottom: 8,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 4,
  },
  stepPill: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 12,
  },
});
