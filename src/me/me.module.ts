import { Module } from '@nestjs/common';
import { LegalModule } from '../legal/legal.module.js';
import { ConsentsController } from './consents.controller.js';
import { ConsentsService } from './consents.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [LegalModule],
  controllers: [ConsentsController, ProfileController],
  providers: [ConsentsService, ProfileService],
  exports: [ConsentsService, ProfileService],
})
export class MeModule {}
