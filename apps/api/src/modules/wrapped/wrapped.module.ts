import { Module } from '@nestjs/common';
import { WrappedController } from './wrapped.controller.js';
import { WrappedService } from './wrapped.service.js';

@Module({ controllers: [WrappedController], providers: [WrappedService] })
export class WrappedModule {}
