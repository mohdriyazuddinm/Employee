import 'dotenv/config';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import employeesRouter from './routes/employees.js';
import authRouter from './routes/auth.js';
import hrmsRouter from './routes/hrms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded photos locally if S3 is not configured
const uploadsDir = path.resolve(__dirname, '..', 'uploads', 'photos');
app.use('/uploads/photos', express.static(uploadsDir));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Employee Directory & Onboarding Portal API',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRouter);
app.use('/api/employees', employeesRouter);
app.use('/api/hrms', hrmsRouter);

// Serve built React frontend bundle in single-service production environments (e.g. Render)
const distDir = path.resolve(__dirname, '..', 'dist');
const distIndex = path.join(distDir, 'index.html');
if (fs.existsSync(distIndex)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      return next();
    }
    return res.sendFile(distIndex);
  });
}

// Global error handler (including Multer file size/type errors)
app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
  res.status(status).json({
    success: false,
    message:
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Profile photo exceeds the 5MB maximum size limit.'
        : err.message || 'Unexpected server error'
  });
});

export default app;
