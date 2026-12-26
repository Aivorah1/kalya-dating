import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
@Catch(HttpException)
export class ApiErrors implements ExceptionFilter {
  catch(error:HttpException,host:ArgumentsHost) {
    const response=host.switchToHttp().getResponse();
    const status=error.getStatus();
    const body=error.getResponse();
    const codes:Record<number,string>={400:'invalid_request',401:'unauthorized',403:'forbidden',404:'unavailable',409:'conflict',413:'file_too_large',429:'rate_limited',503:'temporarily_unavailable'};
    response.status(status).json({statusCode:status,code:codes[status]||'request_failed',
      ...(typeof body==='string'?{message:body}:body)});
  }
}
