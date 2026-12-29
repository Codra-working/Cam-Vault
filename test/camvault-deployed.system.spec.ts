// AI-generated: 이 파일의 배포 시스템 테스트 코드는 OpenAI Codex가 작성했습니다.
import {
  describe, expect, it,
} from '@jest/globals';

// Run against a separate running test stack. Missing infrastructure is a failure, never a skip.
const baseUrl = process.env.CAMVAULT_SYSTEM_BASE_URL ?? 'http://127.0.0.1:3000';

async function request(path: string) {
  const url = new URL(path, baseUrl);
  try {
    return await fetch(url, { signal: AbortSignal.timeout(3000) });
  } catch (cause) {
    throw new Error(`Cannot reach Cam-Vault at ${url}. Start the test stack or set CAMVAULT_SYSTEM_BASE_URL.`, { cause });
  }
}

describe('Deployed Cam-Vault system: public HTTP contract', () => {
  it('reaches the recording service through the deployed gateway', async () => {
    const response = await request('/recording/healthz');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('healthy');
  });

  it('returns usable recording configuration', async () => {
    const response = await request('/recording/config');
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toEqual({
      streams: expect.any(Array),
      targetDir: expect.any(String),
      segmentLength: expect.any(Number),
    });
    const config = body as { streams: unknown[]; targetDir: string; segmentLength: number };
    expect(config.segmentLength).toBeGreaterThan(0);
    expect(config.targetDir.length).toBeGreaterThan(0);
    config.streams.forEach((stream) => expect(stream).toMatch(/^rtsp:\/\//));
  });

  it('denies profile access without an authorization token', async () => {
    const response = await request('/auth/profile');
    expect(response.status).toBe(401);
  });
});
