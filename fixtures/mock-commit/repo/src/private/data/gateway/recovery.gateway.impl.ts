import { HttpClient, Result, toServiceError } from '@scotia/core';
import type { RecoveryGateway } from '../../domain/gateway/recovery.gateway';
import { RecoverySessionMapper } from '../mapper/recovery-session.mapper';

export class RecoveryGatewayImpl implements RecoveryGateway {
  constructor(private readonly http: HttpClient) {}

  async validateOtp(otp: string, deviceId: string) {
    try {
      const response = await this.http.post('/otp/validate', {
        data: { otp, device_id: deviceId },
      });
      return Result.success(RecoverySessionMapper.toDomainModel(response.data));
    } catch (error) {
      return Result.failure(toServiceError(error));
    }
  }
}
