import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { authenticateBiometric, canUseBiometrics } from '../services/authService';

interface LockScreenProps {
  pinCode: string;
  discreetTitle: boolean;
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ pinCode, discreetTitle, onUnlock }) => {
  const { theme } = useTheme();
  const [entered, setEntered] = useState('');
  const [error, setError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    canUseBiometrics().then((ok) => {
      setBioAvailable(ok);
      if (ok) {
        authenticateBiometric(discreetTitle).then((passed) => {
          if (passed) onUnlock();
        });
      }
    });
  }, [onUnlock, discreetTitle]);

  const handleDigit = (d: string) => {
    setError('');
    if (entered.length >= 4) return;
    const next = entered + d;
    setEntered(next);
    if (next.length === 4) {
      if (pinCode && next === pinCode) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setTimeout(() => setEntered(''), 260);
      }
    }
  };

  const handleDelete = () => setEntered((p) => p.slice(0, -1));

  const tryBio = async () => {
    const ok = await authenticateBiometric(discreetTitle);
    if (ok) onUnlock();
    else setError('Biometric authentication cancelled or unavailable.');
  };

  const hasPin = pinCode.length === 4;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <View style={[styles.iconCircle, { backgroundColor: theme.colors.surfaceSage }]}>
          <Ionicons name="shield-checkmark" size={38} color={theme.colors.primary} />
        </View>
        <Text style={[styles.title, { color: theme.colors.text }]}>
          {discreetTitle ? 'Mobility Journal' : 'PelviFlow'}
        </Text>
        <Text style={[styles.sub, { color: theme.colors.textMuted }]}>
          {hasPin ? 'Enter your 4-digit PIN or use fingerprint' : 'Unlock with biometrics to continue'}
        </Text>

        {hasPin && (
          <>
            <View style={styles.dotsRow}>
              {[0, 1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    {
                      backgroundColor:
                        i < entered.length ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                />
              ))}
            </View>
            {error ? <Text style={[styles.error, { color: theme.colors.flare }]}>{error}</Text> : null}

            <View style={styles.pad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'].map((key) => {
                if (key === 'bio') {
                  return (
                    <Pressable
                      key={key}
                      onPress={tryBio}
                      disabled={!bioAvailable}
                      style={[styles.key, { opacity: bioAvailable ? 1 : 0.25 }]}
                    >
                      <Ionicons name="finger-print" size={28} color={theme.colors.primary} />
                    </Pressable>
                  );
                }
                if (key === 'del') {
                  return (
                    <Pressable key={key} onPress={handleDelete} style={styles.key}>
                      <Ionicons name="backspace-outline" size={24} color={theme.colors.textSecondary} />
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={key}
                    onPress={() => handleDigit(key)}
                    style={[
                      styles.key,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text style={[styles.keyText, { color: theme.colors.text }]}>{key}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {!hasPin && (
          <Pressable
            onPress={bioAvailable ? tryBio : onUnlock}
            style={[styles.unlockBtn, { backgroundColor: theme.colors.primary }]}
          >
            <Ionicons name="finger-print" size={22} color={theme.colors.textOnPrimary} />
            <Text style={[styles.unlockText, { color: theme.colors.textOnPrimary }]}>
              {bioAvailable ? 'Unlock with Biometrics' : 'Continue'}
            </Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  iconCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: { fontSize: 26, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 6, marginBottom: 24, textAlign: 'center' },
  dotsRow: { flexDirection: 'row', gap: 16, marginBottom: 14 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  error: { fontSize: 12, fontWeight: '600', marginBottom: 12 },
  pad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 264,
    justifyContent: 'space-between',
    gap: 14,
    marginTop: 10,
  },
  key: {
    width: 76,
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 24, fontWeight: '700' },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 26,
    paddingVertical: 14,
    borderRadius: 999,
    marginTop: 12,
  },
  unlockText: { fontSize: 15, fontWeight: '700' },
});
