import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '..', '..', 'uploads', 'photos');

const REGION = process.env.AWS_REGION || 'ap-south-1';
const BUCKET = process.env.AWS_S3_BUCKET_NAME;

function isS3Configured() {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      BUCKET &&
      !process.env.AWS_ACCESS_KEY_ID.startsWith('your_') &&
      !BUCKET.startsWith('your-')
  );
}

function getS3Client() {
  return new S3Client({
    region: REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
    }
  });
}

function sanitizeFileName(name = 'photo.jpg') {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-');
}

/**
 * Uploads an in-memory Multer file buffer to AWS S3,
 * or automatically falls back to 100% Free local storage if AWS S3 is not configured.
 * Returns { photoUrl, photoKey, warning? }.
 */
export async function uploadEmployeePhoto(file) {
  if (!file) {
    return { photoUrl: null, photoKey: null };
  }

  const sanitized = sanitizeFileName(file.originalname);
  const fileName = `${Date.now()}-${sanitized}`;

  // 1. If AWS S3 credentials are configured, stream directly to S3 bucket
  if (isS3Configured()) {
    try {
      const photoKey = `employees/${fileName}`;
      const client = getS3Client();
      await client.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: photoKey,
          Body: file.buffer,
          ContentType: file.mimetype
        })
      );

      const photoUrl = `https://${BUCKET}.s3.${REGION}.amazonaws.com/${photoKey}`;
      return { photoUrl, photoKey };
    } catch (err) {
      console.warn('[S3] Upload failed, falling back to local file storage:', err.message);
    }
  }

  // 2. Free Local File Storage Fallback (Zero-cost, works immediately without AWS setup)
  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }

    const filePath = path.join(UPLOADS_DIR, fileName);
    fs.writeFileSync(filePath, file.buffer);

    const photoUrl = `/uploads/photos/${fileName}`;
    const photoKey = `local:${fileName}`;

    return { photoUrl, photoKey };
  } catch (err) {
    console.error('[LocalStorage] Photo save failed:', err);
    return {
      photoUrl: null,
      photoKey: null,
      warning: 'Could not store image locally or on S3.'
    };
  }
}

/**
 * Removes an employee photo from AWS S3 or local storage.
 */
export async function deleteEmployeePhoto(photoKey) {
  if (!photoKey) return;

  if (photoKey.startsWith('local:')) {
    try {
      const fileName = photoKey.replace('local:', '');
      const filePath = path.join(UPLOADS_DIR, fileName);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (err) {
      console.warn('[LocalStorage] Delete file error:', err.message);
    }
    return;
  }

  if (!isS3Configured()) return;

  try {
    const client = getS3Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: BUCKET,
        Key: photoKey
      })
    );
  } catch (err) {
    console.warn(`[S3] Failed to delete object "${photoKey}":`, err.message);
  }
}
