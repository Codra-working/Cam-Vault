import { FactoryProvider, Module, Scope } from '@nestjs/common';
import { FormatContext } from 'node-av';
import FormatContextWrapper from './ContextWrapper';

const FormatContextProvider:FactoryProvider = {
  provide: 'FormatContextProvider',
  useFactory: () => new FormatContext(),
  scope: Scope.TRANSIENT,
};

@Module({
  providers: [FormatContextWrapper, FormatContextProvider],
  exports: [FormatContextWrapper],
})
export default class FormatContextWrapperModule {}
