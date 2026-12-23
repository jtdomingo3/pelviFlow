import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/context/AppContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { RootNavigator } from './src/navigation/RootNavigator';
import { LockScreen } from './src/components/LockScreen';

const AppShell: React.FC = () => {
  const { ready, settings, updateSettings } = useApp();
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    if (ready && !settings.appLockEnabled) {
      setUnlocked(true);
    }
  }, [ready, settings.appLockEnabled]);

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
