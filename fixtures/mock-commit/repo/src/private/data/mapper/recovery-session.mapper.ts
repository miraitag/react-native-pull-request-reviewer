import type { RecoverySessionDomainModel } from '../../domain/model/recovery-session.domain-model';
import type { RecoverySessionDataModel } from '../api/model/recovery-session.data-model';

export const RecoverySessionMapper = {
  toDomainModel: (data: RecoverySessionDataModel.Response): RecoverySessionDomainModel => ({
    expiresAt: new Date(data.expires_at),
    maskedPhone: data.masked_phone,
    sessionId: data.session_id,
  }),
};
