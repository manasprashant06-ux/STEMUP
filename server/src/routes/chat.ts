import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { DbAdapter } from '../db/client.js';
import { generateChatReply } from '../services/chat.js';

export function createChatRouter(db: DbAdapter) {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json({
      geminiConfigured: Boolean(env.gemini.apiKey.trim()),
      model: env.gemini.model,
    });
  });

  router.post('/', async (req, res, next) => {
    try {
      const body = z
        .object({
          message: z.string().trim().min(1).max(600),
          history: z
            .array(
              z.object({
                role: z.enum(['user', 'assistant']),
                text: z.string().max(1000),
              })
            )
            .max(10)
            .optional(),
        })
        .parse(req.body);

      const result = await generateChatReply(db, body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
