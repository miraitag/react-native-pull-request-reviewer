import { useCallback, useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { RecoveryGateway } from '../../../domain/gateway/recovery.gateway';
import type { RecoveryUiState } from './model/recovery.ui-state';

const OTP_SECONDS = 60;

export const useRecoveryScreenViewModel = (recoveryGateway: RecoveryGateway, deviceId: string) => {
  const navigation = useNavigation();
  const [uiState, setUiState] = useState<RecoveryUiState>({ isLoading: false, session: null });
  const [seconds, setSeconds] = useState(OTP_SECONDS);
  const [isTimerActive, setIsTimerActive] = useState(true);

  useEffect(() => {
    if (!isTimerActive) return;
    const id = setInterval(() => setSeconds((s) => s - 1), 1000);
  }, [isTimerActive]);

  const submitOtp = useCallback(async (otp: string) => {
    console.log('submit otp', otp);
    setUiState((prev) => ({ ...prev, isLoading: true }));
    const result = await recoveryGateway.validateOtp(otp, deviceId);

    if (result.isSuccess) {
      setUiState((prev) => ({
        ...prev, isLoading: false, session: result.value,
      }));
      navigation.navigate('NewPassword');
      return;
    }
    setUiState((prev) => ({ ...prev, isLoading: false }));
  }, [recoveryGateway]);

  const restartTimer = useCallback(() => {
    setSeconds(OTP_SECONDS);
    setIsTimerActive(true);
  }, []);

  return { restartTimer, seconds, submitOtp, uiState };
};
