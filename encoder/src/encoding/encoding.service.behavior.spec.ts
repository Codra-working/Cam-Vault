// AI-generated: 이 파일의 테스트 코드는 OpenAI Codex가 작성했습니다.
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import * as fs from 'node:fs';
import { PassThrough } from 'node:stream';
import { EncodingService } from './encoding.service';
import { FFMPEGBuilderFactory, FFMPEGProcessBuilder, type Codec } from './ffmpegBuilder/FFMPEGBuilder';
import { FFMPEGProcessBuildStrategy } from './ffmpegBuilder/FFMPEGBuilderStrategy';

jest.mock('node:fs', () => ({
  ...jest.requireActual<typeof import('node:fs')>('node:fs'),
  writeFileSync: jest.fn(),
  rmSync: jest.fn(),
}));
jest.mock('@aws-sdk/lib-storage', () => ({ Upload: jest.fn() }));

describe('EncodingService.encode behavior', () => {
  const bucket = 'recordings';
  const key = 'camera-segment.ts';
  const bytes = new Uint8Array([0x47, 0x40, 0x00, 0x10]);
  const tempFile = `${process.cwd()}/${key}`;
  const codecs: Codec[] = ['copy', 'libx264', 'libx265'];
  let moduleRef: TestingModule;
  let service: EncodingService;
  let stdout: PassThrough;
  let builder: FFMPEGProcessBuilder;
  let applyStrategy: jest.SpiedFunction<FFMPEGProcessBuilder['applyStrategy']>;
  let build: jest.SpiedFunction<FFMPEGProcessBuilder['build']>;
  let create: jest.MockedFunction<FFMPEGBuilderFactory['create']>;
  let transformToByteArray: jest.Mock<Promise<Uint8Array>, []>;
  let send: jest.Mock<Promise<unknown>, [GetObjectCommand]>;
  let done: jest.Mock<ReturnType<Upload['done']>, []>;

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    stdout = new PassThrough();
    builder = new FFMPEGProcessBuilder();
    applyStrategy = jest.spyOn(builder, 'applyStrategy').mockReturnThis();
    // Only stdout is consumed; no child process is spawned by this test.
    build = jest.spyOn(builder, 'build')
      .mockReturnValue({ stdout } as unknown as ChildProcessWithoutNullStreams);
    create = jest.fn().mockReturnValue(builder);
    transformToByteArray = jest.fn<Promise<Uint8Array>, []>().mockResolvedValue(bytes);
    send = jest.fn<Promise<unknown>, [GetObjectCommand]>().mockResolvedValue({
      Body: { transformToByteArray },
    });
    done = jest.fn<ReturnType<Upload['done']>, []>().mockResolvedValue({ $metadata: {} });
    // Only Upload.done is used by the service; no network upload is started.
    jest.mocked(Upload).mockImplementation(() => ({ done }) as unknown as Upload);
    moduleRef = await Test.createTestingModule({
      providers: [
        EncodingService,
        { provide: ConfigService, useValue: {} },
        { provide: FFMPEGBuilderFactory, useValue: { create } },
        { provide: S3Client, useValue: { send } },
      ],
    }).compile();
    service = moduleRef.get(EncodingService);
  });

  afterEach(async () => {
    stdout.destroy();
    await moduleRef.close();
    jest.restoreAllMocks();
  });

  it.each(codecs)('downloads, encodes with %s and uploads to the original object key', async (codec) => {
    await expect(service.encode(bucket, key, codec)).resolves.toBeUndefined();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
    expect(send.mock.calls[0][0].input).toEqual({ Bucket: bucket, Key: key });
    expect(transformToByteArray).toHaveBeenCalledTimes(1);
    expect(fs.writeFileSync).toHaveBeenCalledWith(tempFile, bytes);
    expect(create).toHaveBeenCalledTimes(1);
    expect(applyStrategy).toHaveBeenCalledWith(FFMPEGProcessBuildStrategy, {
      inputs: [tempFile], outputs: ['pipe:1'], codec,
    });
    expect(build).toHaveBeenCalledTimes(1);
    expect(Upload).toHaveBeenCalledTimes(1);
    expect(Upload).toHaveBeenCalledWith({
      client: moduleRef.get<S3Client>(S3Client),
      params: { Bucket: bucket, Key: key, Body: stdout },
    });
    expect(done).toHaveBeenCalledTimes(1);
    expect(fs.rmSync).toHaveBeenCalledTimes(1);
    expect(fs.rmSync).toHaveBeenCalledWith(tempFile);
  });

  it('waits for upload completion before deleting the temporary source file', async () => {
    let completeUpload!: (value: Awaited<ReturnType<Upload['done']>>) => void;
    let markUploadStarted!: () => void;
    const uploadStarted = new Promise<void>((resolve) => { markUploadStarted = resolve; });
    const uploadCompletion = new Promise<Awaited<ReturnType<Upload['done']>>>((resolve) => {
      completeUpload = resolve;
    });
    done.mockImplementation(() => {
      markUploadStarted();
      return uploadCompletion;
    });

    const encoding = service.encode(bucket, key, 'libx264');
    await uploadStarted;
    expect(fs.writeFileSync).toHaveBeenCalledWith(tempFile, bytes);
    expect(fs.rmSync).not.toHaveBeenCalled();

    completeUpload({ $metadata: {} });
    await encoding;
    expect(fs.rmSync).toHaveBeenCalledTimes(1);
    expect(fs.rmSync).toHaveBeenCalledWith(tempFile);
  });

  it('propagates a download failure without writing, encoding or uploading', async () => {
    const error = new Error('S3 download failed');
    send.mockRejectedValue(error);

    await expect(service.encode(bucket, key, 'libx264')).rejects.toBe(error);
    expect(transformToByteArray).not.toHaveBeenCalled();
    expect(fs.writeFileSync).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(Upload).not.toHaveBeenCalled();
    expect(fs.rmSync).not.toHaveBeenCalled();
  });

  it('propagates a body decoding failure without starting encoding', async () => {
    const error = new Error('S3 body decoding failed');
    transformToByteArray.mockRejectedValue(error);

    await expect(service.encode(bucket, key, 'libx264')).rejects.toBe(error);
    expect(fs.writeFileSync).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(Upload).not.toHaveBeenCalled();
  });

  it('propagates a temporary file write failure without starting encoding', async () => {
    const error = new Error('disk full');
    jest.mocked(fs.writeFileSync).mockImplementationOnce(() => { throw error; });

    await expect(service.encode(bucket, key, 'libx264')).rejects.toBe(error);
    expect(create).not.toHaveBeenCalled();
    expect(Upload).not.toHaveBeenCalled();
  });

  it('propagates a process creation failure without uploading', async () => {
    const error = new Error('process creation failed');
    build.mockImplementationOnce(() => { throw error; });

    await expect(service.encode(bucket, key, 'libx264')).rejects.toBe(error);
    expect(Upload).not.toHaveBeenCalled();
  });

  it('propagates an upload failure and retains the temporary source file', async () => {
    const error = new Error('S3 upload failed');
    done.mockRejectedValue(error);

    await expect(service.encode(bucket, key, 'libx264')).rejects.toBe(error);
    expect(fs.writeFileSync).toHaveBeenCalledWith(tempFile, bytes);
    expect(done).toHaveBeenCalledTimes(1);
    expect(fs.rmSync).not.toHaveBeenCalled();
  });
});
