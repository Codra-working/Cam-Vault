import { Module } from '@nestjs/common';
import FormatContextWrapperModule from './contextWrapper/contextWrapper.module';
import PassThroughWrapperModule from './passThroughWrapper/passThroughWrapper.module';

@Module({
  imports: [FormatContextWrapperModule, PassThroughWrapperModule],
  exports: [FormatContextWrapperModule, PassThroughWrapperModule],
}) export default class WrapperModule {}// 동적 모듈 필요
