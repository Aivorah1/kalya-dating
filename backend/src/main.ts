import { validateServer } from './config/hosted';
import { NestFactory } from '@nestjs/core';
import type { Request, Response, NextFunction } from 'express';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { WinstonLoggerService } from './common/logger/winston-logger.service';
import { SecurityHeadersMiddleware } from './common/middleware/security-headers.middleware';
import { ApiErrors } from './common/api-errors';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true, rawBody: true,
  });

  const configService = app.get(ConfigService);
  const logger = app.get(WinstonLoggerService);
  const env = configService.get<string>('env');
  const port = configService.get<number>('port') || 3001;

  if(env==='production')validateServer(process.env);

  // Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // CORS
  app.enableCors({
    origin: env === 'production'
      ? [new URL(process.env.FRONTEND_URL || 'https://kalya.app').origin,'capacitor://localhost','https://localhost']
      : true,
    credentials: true,
  });

  // Security headers (all responses)
  app.useLogger(logger);
  app.use(new SecurityHeadersMiddleware().use);

  // Request ID for tracing
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = crypto.randomUUID();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Request-Id', requestId);
    (req as any).requestId = requestId;
    next();
  });

  app.useGlobalFilters(new ApiErrors());

  // Swagger (disabled in production)
  if (env !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('KALYA API')
      .setDescription('Privacy-first, adults-only dating platform API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(port, process.env.HOST || '0.0.0.0');
  logger.log(`KALYA API running on port ${port} [${env}]`);
}

bootstrap();
