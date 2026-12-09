import * as fs from 'node:fs';
import * as path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { resolveUploadDir } from './uploads/avatars.service';

/**
 * Resolves the compiled frontend static directory from STATIC_DIR or default
 * `frontend/dist` relative to backend root, returning null if unavailable.
 */
export function resolveStaticDir(): string | null {
  const configured = process.env.STATIC_DIR;
  const candidate =
    configured && configured.trim().length > 0
      ? path.resolve(configured.trim())
      : path.resolve(__dirname, '../../frontend/dist');

  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
    return null;
  }

  const indexFile = path.join(candidate, 'index.html');
  if (!fs.existsSync(indexFile) || !fs.statSync(indexFile).isFile()) {
    return null;
  }

  return candidate;
}

function isReservedPrefix(requestPath: string): boolean {
  return (
    requestPath === '/api' ||
    requestPath.startsWith('/api/') ||
    requestPath === '/uploads' ||
    requestPath.startsWith('/uploads/')
  );
}

export function setupApp(app: INestApplication): INestApplication {
  app.use(express.json({ limit: '15mb' }));

  const uploadDir = resolveUploadDir();
  fs.mkdirSync(uploadDir, { recursive: true });
  app.use('/uploads', express.static(uploadDir));
  app.use('/uploads', (_req: Request, res: Response) => {
    res.status(404).json({
      statusCode: 404,
      message: 'Not Found',
      error: 'Not Found',
    });
  });

  const staticDir = resolveStaticDir();
  if (staticDir) {
    const indexFile = path.join(staticDir, 'index.html');
    app.use(express.static(staticDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (isReservedPrefix(req.path)) {
        next();
        return;
      }
      res.sendFile(indexFile, (err) => {
        if (err) {
          next(err);
        }
      });
    });
  }

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  return app;
}
