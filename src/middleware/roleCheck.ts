import { Request, Response, NextFunction } from 'express';
import { PermisoModel } from '../models/Permiso';

// Caché en memoria: codigo -> _id.toString() de MongoDB
let permisosGuardados = new Map<string, string>();

export const refrescarCachePermisos = async () => {
  const permisos = await PermisoModel.find().select('_id codigo').lean();
  permisosGuardados = new Map(permisos.map((p) => [p.codigo, p._id.toString()]));
};

// Helper reutilizable para middlewares y controllers
export const usuarioTienePermiso = async (
  req: Request,
  codigoPermiso: string
): Promise<boolean> => {
  if (!req.user) return false;

  // Si la caché está vacía (ej. primer request en tests), la hidrata desde MongoDB
  if (!permisosGuardados.has(codigoPermiso)) {
    await refrescarCachePermisos();
  }

  const permisoObjectId = permisosGuardados.get(codigoPermiso);
  return Boolean(permisoObjectId && req.user.permisos?.includes(permisoObjectId));
};

export const requirePermission = (codigoPermiso: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado' });
    }

    const autorizado = await usuarioTienePermiso(req, codigoPermiso);
    if (!autorizado) {
      return res.status(403).json({ error: 'Acceso denegado: Permisos insuficientes' });
    }

    next();
  };
};

// Permite el acceso si el usuario posee AL MENOS UNO de los permisos indicados
export const requireAnyPermission = (...codigosPermiso: string[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado' });
    }

    for (const codigo of codigosPermiso) {
      if (await usuarioTienePermiso(req, codigo)) {
        return next();
      }
    }

    return res.status(403).json({ error: 'Acceso denegado: Permisos insuficientes' });
  };
};