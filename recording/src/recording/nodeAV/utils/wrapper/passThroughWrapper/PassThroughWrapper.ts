import { Injectable, Scope } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import Wrapper from '../wrapper';

/**
 * Custom wrapper class of Readable
 */
@Injectable({ scope: Scope.TRANSIENT })
export default class PassThroughWrapper extends Wrapper<PassThrough> {
  startedAt:string;

  constructor(inner:PassThrough) {
    super(inner);
    this.startedAt = new Date().toISOString();
  }
}
