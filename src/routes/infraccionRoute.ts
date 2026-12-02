import { Router } from 'express';
import {
  generarInfraccion,
  listarInfracciones,
  obtenerInfraccionPorId,
  obtenerInfraccionPorCodigoBarras,
  generarDescargo,
  anularInfraccion,
  obtenerTiposFalta,
  listarTiposFaltaAdmin,
  crearTipoFalta,
  actualizarTipoFalta,
  importarTiposFaltaMasivo,
} from '../controller/infraccionController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePermission,requireAnyPermission } from '../middleware/roleCheck';

const router = Router();

// Nomenclador para inspectores (solo activos, sin montos)
router.get('/tipos-falta', requireAuth, obtenerTiposFalta);

// Administración del nomenclador y tarifario
router.get('/tipos-falta/admin', requireAuth, requirePermission('faltas:gestionar'), listarTiposFaltaAdmin);
router.post('/tipos-falta', requireAuth, requirePermission('faltas:gestionar'), crearTipoFalta);
router.post('/tipos-falta/masivo', requireAuth, requirePermission('faltas:gestionar'), importarTiposFaltaMasivo);
router.put('/tipos-falta/:id', requireAuth, requirePermission('faltas:gestionar'), actualizarTipoFalta);

// Rutas de actas de infracción
router.get('/codigo/:codigo', requireAuth, requirePermission('infraccion:ver'), obtenerInfraccionPorCodigoBarras);
router.post('/', requireAuth, requirePermission('infraccion:crear'), generarInfraccion);
router.get('/', requireAuth, requireAnyPermission('infraccion:ver', 'infraccion:crear'), listarInfracciones);router.get('/:id', requireAuth, requirePermission('infraccion:ver'), obtenerInfraccionPorId);
router.put('/:id/descargo', requireAuth, requirePermission('infraccion:descargo'), generarDescargo);
router.put('/:id/anular', requireAuth, requirePermission('infraccion:anular'), anularInfraccion);

export default router;
