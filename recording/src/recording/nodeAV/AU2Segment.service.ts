import {
  Duplex,
  PassThrough,
  Readable, Writable,
} from 'node:stream';
import {

  AV_CODEC_ID_H264,
  AVMEDIA_TYPE_VIDEO,
  FFmpegError, FormatContext, IOContext, Packet,
  Rational,

} from 'node-av';
import { Injectable } from '@nestjs/common';
import * as sdpTransform from 'sdp-transform';
import { Details } from 'packages/yellowstone/dist';
import AU2Packet from './utils/muxing';

import { FirstAUHead } from './utils/types/first-auhead';
import { AccessUnit } from './utils/types/acess-unit';
import CircularQueue from './utils/CircularQueue';
/**
 * A WritableStream which Transforms AUs(Frames) to a video segment file.
 * You can access to output streams by referencing internal readableQueue.
 * readableQueue stores a series of Readable.
 * You can access to video segment format by reading Readable.
 * Video segment is stored in MPEG.ts format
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

  nextPacket:Packet|null;

  baseAU:AccessUnit;

  cirAU:AccessUnit;

  dest:Writable;

  readableQueue:CircularQueue<Readable>;// 큐로 바꾸고 제너레이터 사용하기

  passThrough:PassThrough;

  length:number;

  sessionDiscription:sdpTransform.MediaDescription;

  /**
   * Constructor of AU2Segment. *AllowHalfOpen is always false
   * ObjectedMode is always enbled. if it is false this class would not work
   * @param writableOptionsWrapper: Wrapper of WritableOptions
   */
  constructor() {
    super({
      objectMode: true,
      allowHalfOpen: true,
      autoDestroy: false,
    });
    this.firstAUFlag = true;
    this.readableQueue = new CircularQueue<Readable>(100);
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
  }

  // Todo: add stream termination logic
  _read(size: number): void {
    let isQStreamEmpty = this.readableQueue.isEmpty();
    let next = true;
    if (isQStreamEmpty && !this.writable) {
      this.push(null);
      return;
    }
    while (!isQStreamEmpty && next) {
      const oStream = this.readableQueue.dequeue();
      next = this.push(oStream);
      isQStreamEmpty = this.readableQueue.isEmpty();
    }
  }

  /**
   * Implamentation of Writable._write()
   * Frame is passed as chunk.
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
      const packet = AU2Packet(au, relativeTimestamp, this.streamIndex);
      this.accumulatePackets(packet)
        .catch(callback)
        .then(
          () => callback(null),
          (reason) => {
            const err = new Error(`Packet is rejected${reason}`);
            callback(err);
          },
        );
    };
    if (this.firstAUFlag) {
      this.createPipeLine()
        .catch(callback)
        .then(() => {
          this.updateBaseTimestamp(chunk);
          this.firstAUFlag = false;
          reformat(chunk);
        }, (reason) => {
          const err = new Error(`CreatePipeline is rejected ${reason}`);
          callback(err);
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
    this.readableQueue.enqueue(passThrough);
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
    if (fps && timeBase) {
      stream.avgFrameRate = new Rational(1, typeof fps === 'number' ? fps : parseInt(fps, 10));
      stream.timeBase = new Rational(1, typeof timeBase === 'number' ? timeBase : parseInt(timeBase, 10));
      stream.codecpar.frameRate = new Rational(1, typeof fps === 'number' ? fps : parseInt(fps, 10));
    } else {
      throw Error('FFMPEG: Invalid input');
    }

    stream.codecpar.codecType = AVMEDIA_TYPE_VIDEO;
    stream.codecpar.codecId = AV_CODEC_ID_H264;

    console.log('Writing Headers...');
    const ret2 = await oFmtCtx.writeHeader(null);
    FFmpegError.throwIfError(ret2, 'writeHeader');
    console.log('Header writing suceed');

    this.updateBaseTimestamp(this.cirAU);// 이것도 나중에 바꿀 수 있음
  }

  /**
   * Free FormatContext
   * @param context
   */
  removeContext(fmtCtx:FormatContext, psth:PassThrough) {
    // Todo: throw error when pb is undefined
    psth.end();
    const ioCtx = fmtCtx.pb;
    fmtCtx.pb = null;
    ioCtx?.freeContext();
    fmtCtx.freeContext();
  }

  // Todo: close AU2Segment stream when last stream was processed
  async accumulatePackets(packet:Packet) {
    if (this.nextPacket) {
      await this.oFmtCtx.writeFrame(this.nextPacket);
      this.nextPacket.free();
      this.nextPacket = null;
    }
    if (packet.pts < this.segmentDuration * 90000n || packet.isKeyframe !== true) {
      await this.oFmtCtx.writeFrame(packet);// push
      packet.free();
    } else { // eof
      const isAUListOK = this.baseAU.packetType === 'key';
      //        && this.workerPool.size < this.maxConcurrentJobs;

      // if AUListOK process previous segment
      if (isAUListOK) {
        FFmpegError.throwIfError(
          await this.oFmtCtx.writeFrame(null),
          'Failed to flush packets',
        );
      } else {
        const msg = 'Warning: a Segment is dropped';
        console.warn(msg);
      }
      // discard AUList
      this.removeContext(this.oFmtCtx, this.passThrough);
      await this.createPipeLine();
      // pre
      // post
      this.nextPacket = packet;
      packet.dts = 0n;
      packet.pts = 0n;
    }
  }
}
