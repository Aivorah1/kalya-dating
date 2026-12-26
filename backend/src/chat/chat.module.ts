import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ConnectionRequestService } from './connection-request.service';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

@Module({
  controllers: [ChatController, MediaController],
  providers: [ChatService, ConnectionRequestService, MediaService],
  exports: [ChatService, ConnectionRequestService, MediaService],
})
export class ChatModule {}
