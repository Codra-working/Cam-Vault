import { Module } from '@nestjs/common';
import PassThroughWrapper from './PassThroughWrapper';

@Module({
  providers: [PassThroughWrapper],
  exports: [PassThroughWrapper],
})
export default class PassThroughWrapperModule {}
