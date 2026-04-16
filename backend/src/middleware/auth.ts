import { Request, Response, NextFunction } from 'express';

const PASSWORD = process.env.APP_PASSWORD || '';
const TOKEN    = process.env.APP_PASSWORD || ''; // token = password for simplicity

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!PASSWORD) return next(); // auth disabled if no password set

  const header = req.headers['authorization'] ?? '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (token !== TOKEN) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}
