// AI-generated: 이 파일의 통합 테스트 코드는 OpenAI Codex가 작성했습니다.
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { expect } from '@jest/globals';
import AuthModule from './auth.module.ts';
import HttpExceptionFilter from '../filter/http-exception.filter.ts';

describe('Auth HTTP integration with real users, JWT signing and guards', () => {
  let moduleRef: TestingModule | undefined;
  let app: INestApplication | undefined;
  let baseUrl: string;
  let jwt: JwtService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AuthModule] }).compile();
    jwt = moduleRef.get(JwtService);
    app = moduleRef.createNestApplication({ logger: false });
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    if (app) await app.close();
    else await moduleRef?.close();
  });

  function request(path: string, options: RequestInit = {}) {
    return fetch(`${baseUrl}${path}`, { ...options, signal: AbortSignal.timeout(3000) });
  }

  async function login(body: Record<string, string>) {
    return request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function readToken(response: Response) {
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toEqual({ access_token: expect.any(String) });
    return (body as { access_token: string }).access_token;
  }

  it.each([
    { username: 'maria', password: 'guess', id: 2 },
    { username: 'john', password: 'changeme', id: 11 },
  ])('round-trips $username through login and profile with the correct user ID', async (user) => {
    const credentials = { username: user.username, password: user.password };
    const token = await readToken(await login(credentials));
    const payload = await jwt.verifyAsync<{
      sub: number; username: string; iat: number; exp: number;
    }>(token);
    const response = await request('/auth/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(200);
    const profile: unknown = await response.json();
    expect(profile).toEqual({
      sub: user.id,
      username: user.username,
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(payload.sub).toBe(user.id);
    expect(payload.exp - payload.iat).toBe(60);
  });

  it.each<Record<string, string>>([
    { username: 'maria', password: 'wrong-password' },
    { username: 'unknown-camera-user', password: 'guess' },
    {},
  ])('rejects invalid or missing credentials: %p', async (credentials) => {
    const response = await login(credentials);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      statusCode: 401,
      timestamp: expect.any(String),
      path: '/auth/login',
    });
  });

  it.each([undefined, 'Basic credentials', 'Bearer not-a-jwt'])(
    'rejects an absent or invalid authorization header: %p',
    async (authorization) => {
      const response = await request('/auth/profile', {
        headers: authorization ? { Authorization: authorization } : {},
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        statusCode: 401,
        timestamp: expect.any(String),
        path: '/auth/profile',
      });
    },
  );

  it('rejects an expired token signed with the real application secret', async () => {
    const token = await jwt.signAsync({ sub: 2, username: 'maria' }, { expiresIn: -1 });
    const response = await request('/auth/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await jwt.signAsync({ sub: 2, username: 'maria' }, { secret: 'integration-test-only' });
    const response = await request('/auth/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(401);
  });
});
