// AI-generated: 이 파일의 시스템 테스트 코드는 OpenAI Codex가 작성했습니다.
import {
  afterAll, beforeAll, beforeEach, describe, expect, it,
} from '@jest/globals';
import startGatewayControlPlane from '@cam-vault/gateway/src/record/control-plane.test.fixture.ts';
import {
  initialStreams, startRecordingControlPlane,
} from '@cam-vault/recording/test/support/control-plane.fixture.ts';

describe('Cam-Vault control-plane system over real HTTP and TCP', () => {
  let recording: Awaited<ReturnType<typeof startRecordingControlPlane>> | undefined;
  let gateway: Awaited<ReturnType<typeof startGatewayControlPlane>> | undefined;

  beforeAll(async () => {
    recording = await startRecordingControlPlane();
    gateway = await startGatewayControlPlane(recording.port);
  }, 20000);

  beforeEach(() => {
    recording?.reset();
  });

  afterAll(async () => {
    try {
      await gateway?.close();
    } finally {
      await recording?.close();
    }
  });

  async function request(path: string, options: RequestInit = {}) {
    if (!gateway) throw new Error('The gateway did not start');
    return fetch(`${gateway.baseUrl}${path}`, { ...options, signal: AbortSignal.timeout(3000) });
  }

  function post(path: string, body: object) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('forwards the health check from HTTP to the recording TCP service', async () => {
    const response = await request('/recording/healthz');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('healthy');
  });

  it('aggregates recording settings from separate TCP requests', async () => {
    const response = await request('/recording/config');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      streams: initialStreams, targetDir: 'system-test-recordings', segmentLength: 10,
    });
  });

  it.each([0, 1])('retrieves stream %i by its HTTP route parameter', async (index) => {
    const response = await request(`/recording/config/rtsp/urls/${index}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(initialStreams[index]);
  });

  it('adds the submitted RTSP URL and returns it in the next list request', async () => {
    const url = 'rtsp://camera-three:8554/new-stream';
    const added = await post('/recording/config/rtsp/urls', { url });
    expect(added.status).toBe(201);
    await added.text();
    const response = await request('/recording/config/rtsp/urls');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([...initialStreams, url]);
  });

  it('deletes only the requested stream and preserves the other stream', async () => {
    const removed = await request('/recording/config/rtsp/urls/0', { method: 'DELETE' });
    expect(removed.status).toBe(200);
    expect(await removed.text()).toBe(initialStreams[0]);
    const response = await request('/recording/config/rtsp/urls');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([initialStreams[1]]);
  });

  it('persists the submitted segment length across the HTTP/TCP boundary', async () => {
    const updated = await post('/recording/config/segmentLength', { segmentLength: 15 });
    expect(updated.status).toBe(201);
    await updated.text();
    const response = await request('/recording/config/segmentLength');
    expect(response.status).toBe(200);
    expect(await response.json()).toBe(15);
  });

  it('persists the submitted storage bucket across the HTTP/TCP boundary', async () => {
    const updated = await post('/recording/config/Bucket', { Bucket: 'updated-test-recordings' });
    expect(updated.status).toBe(201);
    await updated.text();
    const response = await request('/recording/config/Bucket');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('updated-test-recordings');
  });

  it('returns RabbitMQ configuration without contacting the broker', async () => {
    const response = await request('/recording/config/rabbitmq/urls');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(['amqp://127.0.0.1:5672']);
  });

  it('keeps concurrent HTTP/TCP responses associated with the correct requests', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
      const streamIndex = index % initialStreams.length;
      const response = await request(`/recording/config/rtsp/urls/${streamIndex}`);
      return { status: response.status, body: await response.text(), streamIndex };
    }));
    results.forEach(({ status, body, streamIndex }) => {
      expect(status).toBe(200);
      expect(body).toBe(initialStreams[streamIndex]);
    });
  });

  it('returns a structured 404 for an unknown HTTP route', async () => {
    const response = await request('/recording/unknown-system-test-route');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      statusCode: 404,
      timestamp: expect.any(String),
      path: '/recording/unknown-system-test-route',
    });
  });
});
