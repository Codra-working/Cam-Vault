import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { DBModule } from 'src/DB/DB.module';
import { StorageModule } from 'src/storage/storage.module';
import { FFMPEGBuilderModule } from './ffmpegBuilder/FFMPEGbuilder.module';
import { RecordingController } from './recording.controller';
import RecordingService from './recording.service';
import AVChannel from './nodeAV/AU2Segment.service';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'RMQ_SERVICE',
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.RMQ,
          options: {
            urls: [configService.getOrThrow<string>('rabbitmq.urls')],
            queue: configService.getOrThrow<string>('rabbitmq.queues'),
            queueOptions: {
              durable: true,
            },
          },
        }),
      },
    ]),
    StorageModule,
    ConfigModule,
    FFMPEGBuilderModule,
    DBModule,
    AVChannel,
  ],
  controllers: [RecordingController],
  providers: [RecordingService],
  exports: [RecordingService],
})
export default class RecordingModule {}
