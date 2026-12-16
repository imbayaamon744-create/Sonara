import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { JamController } from './jam.controller.js';
import { JamService } from './jam.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RealtimeService } from './realtime.service.js';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [JamController],
  providers: [RealtimeService, JamService, RealtimeGateway],
  exports: [RealtimeService, JamService],
})
export class RealtimeModule {}
