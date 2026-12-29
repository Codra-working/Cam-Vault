import { Module } from '@nestjs/common';
import CircularQueue from './CircularQueue';
import WritableBuffer from './WritableConsole';
import WrapperModule from './wrapper/wrapper.module';

@Module({
  imports: [WrapperModule],
  providers: [CircularQueue, WritableBuffer],
  exports: [CircularQueue, WritableBuffer, WrapperModule],
}) export default class UtilModule {}
