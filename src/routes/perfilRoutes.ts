import { Router } from 'express';
import { listarPerfiles, listarPermisos,eliminarPerfil, crearPerfil, actualizarPermisosPerfil } from '../controller/PerfilController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePermission } from '../middleware/roleCheck';

const router = Router();

// 1. Cualquier usuario autenticado puede consultar el diccionario de permisos
router.get('/permisos', requireAuth, listarPermisos);

// 2. El resto de rutas administrativas requieren el permiso de gestión
router.use(requireAuth, requirePermission('perfiles:gestionar'));

router.get('/', listarPerfiles);
router.post('/', crearPerfil);
router.patch('/:id/permisos', actualizarPermisosPerfil);
router.delete('/:id', requireAuth, requirePermission('perfiles:gestionar'), eliminarPerfil);
export default router;
