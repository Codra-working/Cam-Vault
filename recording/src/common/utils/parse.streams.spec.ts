// AI-generated: 이 파일의 테스트 코드는 OpenAI Codex가 작성했습니다.
import { parseStreams } from './parse';

describe('parseStreams with real RTSP validation', () => {
  const firstStream = 'rtsp://camera-one:554/live';
  const secondStream = 'rtsp://viewer:password@camera-two:8554/stream?channel=2';

  it.each(['', ' \t\n ', ', ,,,'])('returns an empty list for %p', (input) => {
    expect(parseStreams(input)).toEqual([]);
  });

  it('trims entries, skips empty entries and preserves stream order', () => {
    expect(parseStreams(` , ${firstStream},,\n${secondStream}\t, `))
      .toEqual([firstStream, secondStream]);
  });

  it('preserves duplicate streams', () => {
    expect(parseStreams(`${firstStream},${firstStream}`)).toEqual([firstStream, firstStream]);
  });

  it.each([
    `https://camera-three/live,${firstStream},${secondStream}`,
    `${firstStream},https://camera-three/live,${secondStream}`,
    `${firstStream},${secondStream},https://camera-three/live`,
  ])('rejects the entire list when an entry is not RTSP: %s', (input) => {
    expect(() => parseStreams(input)).toThrow('invalid RTSP URL');
  });
});
