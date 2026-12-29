import { Module } from '@nestjs/common';
import { LegalModule } from '../legal/legal.module.js';
import { ConsentsController } from './consents.controller.js';
import { ConsentsService } from './consents.service.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [LegalModule],
  controllers: [ConsentsController],
  providers: [ConsentsService, ProfileService],
  exports: [ConsentsService, ProfileService],
})
export class MeModule {}
