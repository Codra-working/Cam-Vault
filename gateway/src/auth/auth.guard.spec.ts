// AI-generated: 이 파일의 테스트 코드는 OpenAI Codex가 작성했습니다.
import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import AuthGuard from './auth.guard.ts';
import { jwtConstants } from './constants.ts';

describe('AuthGuard.canActivate', () => {
  let moduleRef: TestingModule;
  let guard: AuthGuard;
  let verifyAsync: jest.Mock<JwtService['verifyAsync']>;

  function createContext(authorization?: string) {
    const request: {
      headers: { authorization?: string };
      user?: Record<string, unknown>;
    } = { headers: { authorization } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
    return { context, request };
  }

  beforeEach(async () => {
    verifyAsync = jest.fn<JwtService['verifyAsync']>();
    moduleRef = await Test.createTestingModule({
      providers: [AuthGuard, { provide: JwtService, useValue: { verifyAsync } }],
    }).compile();
    guard = moduleRef.get(AuthGuard);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('verifies the bearer token and attaches the verified payload to the request', async () => {
    const payload = { sub: 42, username: 'camera-admin' };
    const { context, request } = createContext('Bearer signed-token');
    verifyAsync.mockResolvedValue(payload);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(verifyAsync).toHaveBeenCalledTimes(1);
    expect(verifyAsync).toHaveBeenCalledWith('signed-token', { secret: jwtConstants.secret });
    expect(request.user).toBe(payload);
  });

  it.each([undefined, '', 'Bearer', 'Bearer ', 'Basic credentials'])(
    'rejects an absent or unusable bearer header: %p',
    async (authorization) => {
      const { context, request } = createContext(authorization);

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(verifyAsync).not.toHaveBeenCalled();
      expect(request.user).toBeUndefined();
    },
  );

  it.each(['invalid signature', 'jwt expired'])(
    'rejects a token when verification fails: %s',
    async (message) => {
      const { context, request } = createContext('Bearer rejected-token');
      verifyAsync.mockRejectedValue(new Error(message));

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(verifyAsync).toHaveBeenCalledTimes(1);
      expect(request.user).toBeUndefined();
    },
  );
});
