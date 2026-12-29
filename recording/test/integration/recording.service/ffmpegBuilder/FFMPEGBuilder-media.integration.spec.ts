// AI-generated: 이 파일의 통합 테스트 코드는 OpenAI Codex가 작성했습니다.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { FFMPEGProcessBuilder } from '../../../../src/recording/ffmpegBuilder/FFMPEGBuilder';

// Real processes and in-memory pipes keep media fixtures out of the source tree.
function collectProcess(child: ChildProcessWithoutNullStreams, input?: Buffer) {
  return new Promise<{ code: number | null; stdout: Buffer; stderr: string }>((resolve, reject) => {
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, 8000);
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      const stderr = Buffer.concat(errors).toString();
      if (timedOut) {
        reject(new Error(`Media process exceeded 8 seconds: ${stderr}`));
        return;
      }
      resolve({ code, stdout: Buffer.concat(output), stderr });
    });
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

function createVideoBuilder() {
  return new FFMPEGProcessBuilder()
    .addGlobalOption('-loglevel', 'error')
    .inputOption('-f', 'lavfi')
    .inStream('testsrc=duration=1:size=32x32:rate=5')
    .codec('libx264')
    .outputOption('-pix_fmt', 'yuv420p')
    .outputOption('-threads', '1')
    .outputOption('-f', 'mpegts')
    .outStream('pipe:1')
    .commit();
}

describe('FFMPEGBuilder real media integration', () => {
  it('produces MPEG-TS containing five decodable H.264 frames', async () => {
    const media = await collectProcess(createVideoBuilder().build());
    expect({ code: media.code, stderr: media.stderr }).toEqual({ code: 0, stderr: '' });
    expect(media.stdout.length).toBeGreaterThan(0);
    expect(media.stdout[0]).toBe(0x47);

    const probe = await collectProcess(spawn('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-count_frames',
      '-show_entries', 'stream=codec_name,width,height,nb_read_frames',
      '-of', 'json', '-i', 'pipe:0',
    ]), media.stdout);
    expect({ code: probe.code, stderr: probe.stderr }).toEqual({ code: 0, stderr: '' });
    const metadata: unknown = JSON.parse(probe.stdout.toString());
    expect(metadata).toEqual(expect.objectContaining({
      streams: [{
        codec_name: 'h264', width: 32, height: 32, nb_read_frames: '5',
      }],
    }));
  }, 20000);

  it('supports the copy codec without losing frames in an MPEG-TS round trip', async () => {
    const source = await collectProcess(createVideoBuilder().build());
    expect(source.code).toBe(0);
    const copy = new FFMPEGProcessBuilder()
      .addGlobalOption('-loglevel', 'error')
      .inputOption('-f', 'mpegts')
      .inStream('pipe:0')
      .codec('copy')
      .outputOption('-f', 'mpegts')
      .outStream('pipe:1')
      .commit();
    const copied = await collectProcess(copy.build(), source.stdout);
    expect({ code: copied.code, stderr: copied.stderr }).toEqual({ code: 0, stderr: '' });
    const probe = await collectProcess(spawn('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-count_frames',
      '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', '-i', 'pipe:0',
    ]), copied.stdout);
    expect(probe.code).toBe(0);
    const metadata: unknown = JSON.parse(probe.stdout.toString());
    expect(metadata).toEqual(expect.objectContaining({
      streams: [{ codec_name: 'h264', nb_read_frames: '5' }],
    }));
  }, 30000);

  it('reports invalid input as a nonzero exit without producing video', async () => {
    const builder = new FFMPEGProcessBuilder()
      .addGlobalOption('-loglevel', 'error')
      .inputOption('-f', 'lavfi')
      .inStream('camvault_missing_filter')
      .outputOption('-f', 'mpegts')
      .outStream('pipe:1')
      .commit();
    const result = await collectProcess(builder.build());
    expect(result.code).not.toBeNull();
    expect(result.code).not.toBe(0);
    expect(result.stderr).toMatch(/No such filter/i);
    expect(result.stdout).toHaveLength(0);
  }, 10000);
});
