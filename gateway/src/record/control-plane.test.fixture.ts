// AI-generated: 이 파일의 시스템 테스트 지원 코드는 OpenAI Codex가 작성했습니다.
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { RecordingModule } from './recording.module.ts';
// import AuthModule from '../auth/auth.module.ts';
import HttpExceptionFilter from '../filter/http-exception.filter.ts';

// Real production modules and TCP client; only configuration and listening ports are test-specific.
export default async function startGatewayControlPlane(recordingPort: number) {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        skipProcessEnv: true,
        isGlobal: true,
        load: [() => ({
          recordingSvcOptions: { host: '127.0.0.1', port: recordingPort },
          storage: { port: 8333 },
        })],
      }),
      RecordingModule,
      // AuthModule,
    ],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalFilters(new HttpExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    return { baseUrl: await app.getUrl(), close: () => app.close() };
  } catch (error) {
    await app.close();
    throw error;
  }
}
