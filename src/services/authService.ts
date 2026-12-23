import * as LocalAuthentication from 'expo-local-authentication';
import { withLockSuppression } from './lockGuard';

export async function canUseBiometrics(): Promise<boolean> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    return hasHardware && isEnrolled;
  } catch {
    return false;
  }
}

export async function authenticateBiometric(discreetTitle = false): Promise<boolean> {
  try {
    const available = await canUseBiometrics();
    if (!available) return false;
    const result = await withLockSuppression(() =>
      LocalAuthentication.authenticateAsync({
        promptMessage: discreetTitle ? 'Unlock Mobility Journal' : 'Unlock PelviFlow',
        fallbackLabel: 'Use PIN',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      })
    );
    return result.success;
  } catch {
    return false;
  }
}
