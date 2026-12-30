import { readFileSync, createWriteStream } from 'node:fs';
import path, { join } from 'node:path';
import {
  Details,
  H264Transport,
} from 'yellowstone';
import * as sdpTransform from 'sdp-transform';
import { spawn } from 'node:child_process';
import { Test, TestingModule } from '@nestjs/testing';
import { pipeline } from 'node:stream/promises';
import parseRtpDump from './utils/parseRTPDump';
import RTPStream from './utils/RTPStream';

import AVChannel from './AU2Segment.service';
import { AU2SegmentModule } from './AU2Segment.module';
import WrapperModule from './utils/wrapper/wrapper.module';
import { FirstAUHead } from './utils/types/first-auhead';

const testSamples = [
  'h264-baseline-320x240-15fps-10s',
  'h264-main-640x360-25fps-10s',
  'h264-main-960x540-24fps-10s',
  'h264-high-1280x720-60fps-10s',
  'h264-high-1920x1080-30fps-10s',
];
describe.each(testSamples)('%s', (fileName:string) => {
  let moduleRef:TestingModule;
  let au2Segment:AVChannel;
  let sdpObj:sdpTransform.SessionDescription;
  let mockedDetails:Details;
  beforeEach(async () => {
    let firstAUHead;
    const workerPool = new Map();
    const streamIndex = 0;
    const options = { firstAUHead, workerPool, streamIndex };
    moduleRef = await Test.createTestingModule({
      imports: [AU2SegmentModule, WrapperModule],
    }).compile();
    au2Segment = await moduleRef.get(AVChannel);
    // we need h264stream for testing
    // read sdp file
    const sdp = readFileSync(join(__dirname, 'testSample', `${fileName}.sdp`));
    const sdpStr = sdp.toString();
    sdpObj = sdpTransform.parse(sdpStr);

    mockedDetails = {
      codec: 'sdpObj',
      mediaSource: sdpObj.media[0],
      rtpChannel: 0,
      rtcpChannel: 0,
    };
  });
  afterEach(() => {});
  test('h264 test: ', async () => {
    // parse sdp buffer
    const _rtpDump = readFileSync(join(__dirname, 'testSample', `${fileName}.rtpdump`));
    const rtpDump = parseRtpDump(_rtpDump);

    // connect and run
    let i = 0;
    const run = async () => {
      const rtpStream = new RTPStream({}, rtpDump);
      const h264Transport:H264Transport = new H264Transport(rtpStream, mockedDetails);

      au2Segment.init(h264Transport.firstAUHead as FirstAUHead, 1n, sdpObj.media[0]);
      // body에서 dest로 쓰기

      await pipeline(h264Transport, au2Segment);
      for await (const readable of au2Segment) {
        const writable = createWriteStream(path.join(__dirname, 'testResult', `${fileName}.output${i}.ts`));
        await pipeline(readable, writable);
        i++;
      }
    };

    await run();

    const analyze = async (j:number) => {
      const filePath = path.join(__dirname, 'testResult', `${fileName}.output${j}.ts`);
      const process = spawn('ffmpeg', `-v error -xerror -i ${filePath} -map 0:v:0 -f null -`.split(' '));

      const promise = new Promise((res, rej) => {
        process.on('close', (code) => {
          if (typeof code === 'number')res(code);
          else rej();
        });
      });

      const process2 = spawn('ffprobe', `-v warning -select_streams v:0 -count_frames -show_entries stream=nb_read_frames:format=duration -of json ${filePath}`.split(' '));

      const promise2 = new Promise((res, rej) => {
        process2.stderr.on('data', (data) => {
          console.log(data);
        });
        process2.on('close', (code) => {
          if (typeof code === 'number')res(code);
          else rej();
        });
      });
      const promise3 = await Promise.all([promise, promise2]);
      return promise3[0];
    };

    for (let j = 0; j < i; j++) {
      const exitcode = await analyze(i - 1);
      expect(exitcode).toBe(0);
    }
  });
});
