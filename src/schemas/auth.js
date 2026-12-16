import { z } from 'zod';
import { passwordNueva } from './comunes.js';

export const login = z.strictObject({
  usuario: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const cambiarPassword = z.strictObject({
  actual: z.string().min(1).max(128),
  nueva: passwordNueva,
});
