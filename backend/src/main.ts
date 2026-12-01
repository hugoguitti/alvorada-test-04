import { NestFactory } from '@nestjs/core';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const envFile = new URL('../.env', import.meta.url);
  if (existsSync(envFile)) loadEnvFile(envFile);

  const { HOST, PORT, FRONTEND_ORIGIN } = process.env;
  if (!HOST || !PORT || !FRONTEND_ORIGIN) {
    throw new Error('Set HOST, PORT, and FRONTEND_ORIGIN in backend/.env.');
  }

  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: FRONTEND_ORIGIN });
  await app.listen(Number(PORT), HOST);
}
await bootstrap();
