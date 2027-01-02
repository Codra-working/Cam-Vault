import {
  Duplex,
  PassThrough,
  Transform, Writable,
} from 'node:stream';
import {
  AV_CODEC_ID_H264,
  AVMEDIA_TYPE_VIDEO,
  FFmpegError, FormatContext, IOContext, Packet,
  Rational,

} from 'node-av';
import { Injectable } from '@nestjs/common';
import * as sdpTransform from 'sdp-transform';

import { FirstAUHead } from './utils/types/first-auhead';
import { AccessUnit } from './utils/types/acess-unit';
import CircularQueue from './utils/CircularQueue';
/**
 * A DuplexStream which Transforms AUs(Frames) to a video segment file in MPEG.ts Format.
 * Note that it provides a transform stream per video segment.
 * In exact you will receive multiple streams for output if your video can be devided by multiple video segements.
 * You can receive streams by calling this Readable.Read() method or using a pipe.
 * Can handle up to single session per instance of this class.
 */
@Injectable()
export default class AVChannel extends Duplex {
  firstAUHead: FirstAUHead;

  startInDate: string = '';

  segmentDuration:bigint;

  baseTimestamp:bigint;

  firstAUFlag:boolean;

  streamIndex:number;

  oFmtCtx:FormatContext;

  nextPacket:boolean;

  baseAU:AccessUnit;

  cirAU:AccessUnit;

  dest:Writable;

  passThrough:PassThrough;

  length:number;

  sessionDiscription:sdpTransform.MediaDescription;

  streamQ:CircularQueue<Transform>;

  manualPushFlag:boolean;

  packet:Packet;

  /**
   * Constructor of AU2Segment. *AllowHalfOpen is always false
   * ObjectedMode is always enbled. If it is false this class would not work
   * @param writableOptionsWrapper: Wrapper of WritableOptions
   */
  constructor() {
    super({
      objectMode: true,
      allowHalfOpen: true,
      autoDestroy: false,
    });
    this.firstAUFlag = true;
  }

  // Supports single video stream only
  init(
    firstAUHead:FirstAUHead,
    segmentDuration:bigint,
    sessionDiscription:sdpTransform.MediaDescription,
  ) {
    this.firstAUHead = firstAUHead;
    this.startInDate = '';
    this.segmentDuration = segmentDuration;
    this.sessionDiscription = sessionDiscription;
    // remove this later
    this.streamIndex = 0;
    this.streamQ = new CircularQueue<Transform>(100);
    this.manualPushFlag = false;
    this.packet = new Packet();
  }

  _read(size: number): void {
    let notEmpty = !this.streamQ.isEmpty();
    let push = true;
    while (notEmpty && push) {
      notEmpty = this.streamQ.isEmpty();
      push = this.push(this.streamQ.dequeue());
    }
    // emptyQ or this.push is false
    // if this.push is false do none
    // if emptyQ we should call this.push later
    if (!notEmpty) {
      // check Q is Empty in next tick
      const chkQNPush = () => {
        if (!this.streamQ.isEmpty()) {
          this.push(this.streamQ.dequeue());
        } else {
          setTimeout(chkQNPush, 0);
        }
      };
      chkQNPush();
    }
  }

  /**
   * Implamentation of Writable._write()
   * AcessUnit(Frame) is passed as chunk.
   * @param chunk an object
   * @param encoding not necessory value yet
   * @param callback _write() callback
   */
  _write(
    chunk: AccessUnit,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    this.cirAU = chunk;
    const reformat = (au: AccessUnit) => {
      const relativeTimestamp = this.firstAUFlag
        ? 0n
        : BigInt.asUintN(32, au.timestamp - this.baseTimestamp);
      const { packet } = this;
      this.au2Packet(packet, au, relativeTimestamp, this.streamIndex);
      Promise.resolve(1).then(() => {
        this.accumulatePackets(packet)
          .then(
            () => callback(null),
            (reason) => {
              callback(reason instanceof Error ? reason : new Error(String(reason)));
            },
          ).then(() => {
            packet.unref();
          });
      });
    };
    if (this.firstAUFlag) {
      this.createPipeLine()
        .then(() => {
          this.updateBaseTimestamp(chunk);
          this.firstAUFlag = false;
          reformat(chunk);
        }, (reason) => {
          callback(reason instanceof Error ? reason : new Error(String(reason)));
        });
    } else {
      reformat(chunk);
    }
  }

  /**
   * Implementation of Writable._final()
   * @param callback
   */
  _final(callback: (error?: Error | null) => void) {
    try {
      // Todo: flush this.passthrough when final
      this.push(null);
      this.packet.free();
      this.removeContext(this.oFmtCtx, this.passThrough);
      callback();
    } catch (error) {
      callback(error as Error);
    }
  }

  /**
   * Update base timestamp of AccessUnit
   * @param au
   */
  updateBaseTimestamp(au:AccessUnit) {
    this.baseAU = au;
    this.baseTimestamp = au.timestamp;
    this.startInDate = new Date().toISOString();
  }

  // Todo: make disable log mod
  async createPipeLine() {
    console.log('creating output stream...');
    console.log('Setting up async I/O callbacks...');
    const oIoCtx = new IOContext();
    const passThrough = new PassThrough({ allowHalfOpen: false });

    this.passThrough = passThrough;

    oIoCtx.allocContextWithCallbacks(
      4096,
      1,
      undefined,
      (buffer:Buffer) => {
        passThrough.write(buffer);
        // Todo: Enable logging when debugging mode
        // console.error('write() called');
      },
      undefined,
    );

    console.log('Creating output FormatContext...');
    // Todo: apply index to FormatContext
    this.oFmtCtx = new FormatContext();
    const ret = this.oFmtCtx.allocOutputContext2(null, 'mpegts', null);
    FFmpegError.throwIfError(ret, 'allocOutputContext2');

    const { oFmtCtx } = this;

    oFmtCtx.pb = oIoCtx;

    console.log('Creating stream...');
    const stream = oFmtCtx.newStream();
    const { sessionDiscription: info } = this;
    stream.id = 0;
    const fps = info.framerate;
    const timeBase = info.rtp[stream.id].rate;
    if (fps) {
      stream.avgFrameRate = new Rational(typeof fps === 'number' ? fps : parseInt(fps, 10), 1);
      stream.codecpar.frameRate = new Rational(typeof fps === 'number' ? fps : parseInt(fps, 10), 1);
    }
    if (timeBase) {
      stream.timeBase = new Rational(typeof timeBase === 'number' ? timeBase : parseInt(timeBase, 10), 1);
    } else {
      throw Error('FFMPEG: Invalid input');
    }

    stream.codecpar.codecType = AVMEDIA_TYPE_VIDEO;
    stream.codecpar.codecId = AV_CODEC_ID_H264;

    console.log('Writing Headers...');
    const ret2 = await oFmtCtx.writeHeader(null);
    FFmpegError.throwIfError(ret2, 'writeHeader');
    console.log('Header writing succeed');
    console.log(`Video processing time: ${Date.now() - new Date(this.startInDate).getTime()}ms`);
    this.updateBaseTimestamp(this.cirAU);// 이것도 나중에 바꿀 수 있음
    this.streamQ.enqueue(passThrough);
  }

  /**
   * Free FormatContext
   * @param context
   */
  removeContext(fmtCtx:FormatContext, psth:PassThrough) {
    psth.end();
    const ioCtx = fmtCtx.pb;
    fmtCtx.pb = null;
    ioCtx?.freeContext();
    fmtCtx.freeContext();
  }

  // Dispetch packets to node-av (a binding of FFMPEG)
  async accumulatePackets(packet:Packet) {
    if (packet.pts < this.segmentDuration * 90000n || packet.isKeyframe !== true) {
      this.oFmtCtx.interleavedWriteFrameSync(packet);// push
    } else { // eof
      const isAUListOK = this.baseAU.packetType === 'key';
      //        && this.workerPool.size < this.maxConcurrentJobs;

      // if AUListOK process previous segment
      if (isAUListOK) {
        FFmpegError.throwIfError(
          this.oFmtCtx.interleavedWriteFrameSync(null),
          'Failed to flush packets',
        );
      } else {
        const msg = 'Warning: a Segment is dropped';
        console.error(msg);
      }

      // discard AUList
      this.removeContext(this.oFmtCtx, this.passThrough);
      // pre
      await this.createPipeLine();

      // post
      packet.dts = 0n;
      packet.pts = 0n;
      this.oFmtCtx.interleavedWriteFrameSync(packet);
    }
  }

  au2Packet(packet:Packet, au:AccessUnit, relativeTimestamp:bigint, streamIndex:number):Packet {
    packet.alloc();
    packet.data = au.data;
    packet.pts = relativeTimestamp;
    packet.dts = relativeTimestamp;
    packet.duration = au.durationTicks;
    packet.isKeyframe = au.packetType === 'key';
    packet.timeBase = { num: 1, den: 90000 };
    packet.streamIndex = streamIndex;
    packet.pos = -1n;
    return packet;
  }
}
