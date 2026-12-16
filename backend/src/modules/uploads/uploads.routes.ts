import { Router } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import { badRequest } from '../../utils/httpError.js';

const uploadDir = resolve(env.UPLOAD_DIR);
mkdirSync(uploadDir, { recursive: true });

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, cb) => {
    cb(null, `${Date.now()}-${randomBytes(8).toString('hex')}${ALLOWED_MIME[file.mimetype] ?? '.img'}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype in ALLOWED_MIME) cb(null, true);
    else cb(badRequest('Format non supporté — JPG, PNG ou WebP uniquement'));
  },
});

export const uploadsRouter = Router();

// POST /api/v1/uploads/image — upload d'image (bannière de tournoi, etc.)
uploadsRouter.post('/image', authenticate, requirePermission('tournament.manage'), upload.single('image'), (req, res) => {
  if (!req.file) throw badRequest('Aucun fichier reçu');
  res.status(201).json({ data: { url: `/uploads/${req.file.filename}` } });
});
