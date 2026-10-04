import type { Result, ServiceError } from '@scotia/core';
import type { RecoverySessionDomainModel } from '../model/recovery-session.domain-model';

export interface RecoveryGateway {
  validateOtp(otp: string, deviceId: string): Promise<Result<RecoverySessionDomainModel, ServiceError>>;
}
