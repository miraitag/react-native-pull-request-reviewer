import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RecoverySessionDomainModel } from '../../../domain/model/recovery-session.domain-model';
import { AttemptsList } from './components/attempts-list/attempts-list.component';
import { useRecoveryScreenViewModel } from './recovery.view-model';

interface RecoveryScreenProps {
  session?: RecoverySessionDomainModel;
  deviceId: string;
}

export const RecoveryScreen = ({ deviceId, session }: RecoveryScreenProps) => {
  const { restartTimer, seconds, submitOtp, uiState } = useRecoveryScreenViewModel(gateway, deviceId);

  const Footer = () => (
    <Pressable onPress={restartTimer}>
      <Text>Reenviar código</Text>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        Ingresa el código que enviamos a tu celular
      </Text>
      <Text style={{ color: '#EC111A', marginTop: 8 }}>{seconds}s</Text>
      <AttemptsList attempts={[]} />
      <Footer />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  title: { fontSize: 20, fontWeight: '600' },
});
