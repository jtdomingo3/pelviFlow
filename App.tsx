import 'react-native-gesture-handler';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/context/AppContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import { LockScreen } from './src/components/LockScreen';
import { isLockSuppressed, shouldRelockAfterBackground } from './src/services/lockGuard';

const AppShell: React.FC = () => {
  const { ready, settings, updateSettings } = useApp();
  const [unlocked, setUnlocked] = useState(false);
  const backgroundedAtRef = useRef<number | null>(null);
  const appLockEnabledRef = useRef(settings.appLockEnabled);

  useEffect(() => {
    appLockEnabledRef.current = settings.appLockEnabled;
  }, [settings.appLockEnabled]);

  useEffect(() => {
    if (ready && !settings.appLockEnabled) {
      setUnlocked(true);
    }
  }, [ready, settings.appLockEnabled]);

  // Re-lock if backgrounded > 60s, except when suppressed for Share/Biometric sheets
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const now = Date.now();
      if (nextState === 'background') {
        if (!isLockSuppressed(now) && backgroundedAtRef.current === null) {
          backgroundedAtRef.current = now;
        }
      } else if (nextState === 'active') {
        const shouldLock = shouldRelockAfterBackground(
          backgroundedAtRef.current,
          now,
          appLockEnabledRef.current,
          isLockSuppressed(now)
        );
        backgroundedAtRef.current = null;
        if (shouldLock) {
          setUnlocked(false);
        }
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <ThemeProvider
      darkMode={settings.darkMode}
      onToggleDarkMode={() => updateSettings({ darkMode: !settings.darkMode })}
    >
      <ThemedContent ready={ready} unlocked={unlocked} onUnlock={() => setUnlocked(true)} />
    </ThemeProvider>
  );
};

const ThemedContent: React.FC<{
  ready: boolean;
  unlocked: boolean;
  onUnlock: () => void;
}> = ({ ready, unlocked, onUnlock }) => {
  const { theme } = useTheme();
  const { settings } = useApp();

  if (!ready) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      {settings.appLockEnabled && !unlocked ? (
        <LockScreen
          pinCode={settings.pinCode}
          discreetTitle={settings.discreetTitleEnabled}
          onUnlock={onUnlock}
        />
      ) : (
        <RootNavigator />
      )}
    </>
  );
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
