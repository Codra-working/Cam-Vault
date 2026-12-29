import {
  FactoryProvider, Module, Scope,
} from '@nestjs/common';
import { PassThrough } from 'node:stream';
import AVChannel from './AU2Segment.service';
import UtilModule from './utils/util.module';

const MyPassThrough:FactoryProvider = {
  provide: 'MyPassThrough',
  useFactory: () => new PassThrough({ objectMode: true }),
};
@Module({
  imports: [UtilModule],
  providers: [AVChannel, MyPassThrough],
  exports: [AVChannel],
}) export class AU2SegmentModule {}
