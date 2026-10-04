import type { RecoverySessionDomainModel } from '../../../../domain/model/recovery-session.domain-model';

export interface RecoveryUiState {
  session: RecoverySessionDomainModel | null;
  isLoading: boolean;
}
