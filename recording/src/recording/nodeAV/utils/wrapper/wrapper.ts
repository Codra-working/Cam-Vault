import { Injectable, Scope } from '@nestjs/common';

@Injectable({ scope: Scope.TRANSIENT })
export default class Wrapper<T> {
  inner:T;

  constructor(inner:T) {
    this.inner = inner;
  }
}
