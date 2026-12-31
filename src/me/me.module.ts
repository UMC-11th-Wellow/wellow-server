import { Module } from '@nestjs/common';
import { ConsentsService } from './consents.service.js';
import { ProfileService } from './profile.service.js';

@Module({ providers: [ConsentsService, ProfileService], exports: [ConsentsService, ProfileService] })
export class MeModule {}
