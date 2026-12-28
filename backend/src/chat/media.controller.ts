import { Controller, Get, Post, Put, Query, Body, Request, UploadedFile, UseInterceptors, Param, Header } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MediaService } from './media.service';

@Controller('media')
export class MediaController {
  constructor(private media: MediaService) {}

  @Post('upload-init')
  init(@Request() req:any,@Body() b:any) {
    return this.media.init(req.user.id,b.conversation_id,b.mime,b.size,b.direct===true);
  }
  @Put('stage/:id')
  @UseInterceptors(FileInterceptor('file',{ limits:{files:1,fileSize:25*1048576+1} }))
  stage(@Request() req:any,@Param('id') id:string,@Query('signature') signature:string,
        @UploadedFile() file:{buffer:Buffer;mimetype:string}) {
    return this.media.stage(req.user.id,id,signature,file);
  }
  @Post('commit')
  commit(@Request() req:any,@Body() b:any) {
    return this.media.commit(req.user.id,b.asset_id,b.checksum);
  }
  @Post(':chatId')
  @UseInterceptors(FileInterceptor('file',{ limits:{files:1,fileSize:25*1048576+1} }))
  hold(@Request() req:any,@Param('chatId') chatId:string,@UploadedFile() file:{buffer:Buffer;mimetype:string}) {
    return this.media.hold(req.user.id,chatId,file);
  }

  @Get(':messageId')
  @Header('Cache-Control','no-store')
  read(@Request() req:any,@Param('messageId') id:string) { return this.media.read(req.user.id,id); }
}
