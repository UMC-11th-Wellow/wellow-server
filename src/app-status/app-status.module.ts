import { Module } from '@nestjs/common';
import { AppStatusController } from './app-status.controller.js';
import { AppStatusService } from './app-status.service.js';

@Module({ controllers: [AppStatusController], providers: [AppStatusService] })
export class AppStatusModule {}
