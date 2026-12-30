import {
  AV_CODEC_ID_H264,
  AVMEDIA_TYPE_VIDEO,
  FFmpegError, FormatContext, IOStream, Rational,
} from 'node-av';
import { Inject, Injectable, Scope } from '@nestjs/common';
import PassThroughWrapper from '../passThroughWrapper/PassThroughWrapper';
import Wrapper from '../wrapper';
import { FirstAUHead } from '../../types/first-auhead';

@Injectable({ scope: Scope.TRANSIENT })
export default class FormatContextWrapper extends Wrapper<FormatContext> {
  output;

  constructor(
  @Inject(FormatContext) inner:FormatContext,
  @Inject(PassThroughWrapper) output:PassThroughWrapper,
  ) {
    super(inner);
    this.output = output;
    FFmpegError.throwIfError(
      this.inner.allocOutputContext2(null, 'mpegts', null),
      '출력 컨텍스트 초기화 실패',
    );
  }

  newStream(
    extradata:FirstAUHead,
    codecType = AVMEDIA_TYPE_VIDEO,
    codecId = AV_CODEC_ID_H264,
    width = 640,
    height = 360,
  ) {
    const stream = this.inner.newStream();
    stream.codecpar.codecType = codecType;
    stream.codecpar.codecId = codecId;
    stream.codecpar.width = width;
    stream.codecpar.height = height;
    stream.codecpar.extradata = extradata;
    stream.timeBase = new Rational(1, 90000);
    return stream;
  }

  async newIO() {
    this.inner.pb = IOStream.createOutput(this.output.inner);
    FFmpegError.throwIfError(
      await this.inner.writeHeader(),
      '헤더 작성 실패',
    );
  }
}
