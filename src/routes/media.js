import { Router } from 'express';
import { existsSync } from 'node:fs';
import { rutaFoto } from '../services/fotos.js';

/** /media/:archivo — selfies con nombre aleatorio no adivinable. Nunca cambian, así que se cachean largo. */
export function rutasMedia(ctx) {
  const r = Router();
  r.get('/:archivo', (req, res) => {
    const ruta = rutaFoto(ctx.config, req.params.archivo);
    if (!ruta || !existsSync(ruta)) return res.status(404).end();
    res.sendFile(ruta, {
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': 'image/webp' },
      dotfiles: 'deny',
    });
  });
  return r;
}
