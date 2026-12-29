// AI-generated: 이 파일의 시스템 테스트 지원 코드는 OpenAI Codex가 작성했습니다.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:net';
import { ConfigModule as RecordingConfigModule } from '../../src/config/config.module';
import { HealthzModule } from '../../src/healthz/healthz.module';

export const initialStreams = ['rtsp://camera-one:554/live', 'rtsp://camera-two:554/live'];

function configuration() {
  return {
    recording: { streams: [...initialStreams], segmentLength: 10 },
    storage: { targetDir: 'system-test-recordings' },
    rabbitmq: { urls: ['amqp://127.0.0.1:5672'] },
  };
}

// This fixture hosts the real configuration and health modules, without camera/DB startup.
export async function startRecordingControlPlane() {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        skipProcessEnv: true,
        isGlobal: true,
        load: [configuration],
      }),
      RecordingConfigModule,
      HealthzModule,
    ],
  }).compile();
  const app = moduleRef.createNestMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { host: '127.0.0.1', port: 0 },
    logger: false,
  });
  try {
    await app.listen();
    const address = app.unwrap<Server>().address();
    if (!address || typeof address === 'string') throw new Error('TCP address is unavailable');
    const config = moduleRef.get(ConfigService);
    return {
      port: address.port,
      close: () => app.close(),
      reset: () => {
        const fresh = configuration();
        config.set('recording', fresh.recording);
        config.set('storage', fresh.storage);
        config.set('rabbitmq', fresh.rabbitmq);
      },
    };
  } catch (error) {
    await app.close();
    throw error;
  }
}
