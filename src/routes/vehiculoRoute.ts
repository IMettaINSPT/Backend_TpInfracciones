import { Router } from 'express';
import { createVehiculo, getVehiculos, getVehiculoByPatente, getVehiculoById, updateVehiculo, addTitularVehiculo, cederTitularidadVehiculo, bajaVehiculo } from '../controller/vehiculoController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePermission } from '../middleware/roleCheck';

const router = Router();

router.get('/patente/:patente', requireAuth, requirePermission('vehiculo:ver'), getVehiculoByPatente);
router.get('/', requireAuth, requirePermission('vehiculo:ver'), getVehiculos);
router.get('/:id', requireAuth, requirePermission('vehiculo:ver'), getVehiculoById);
router.post('/', requireAuth, requirePermission('vehiculo:crear'), createVehiculo);
router.put('/:id', requireAuth, requirePermission('vehiculo:editar'), updateVehiculo);
router.patch('/:id/baja', requireAuth, requirePermission('vehiculo:editar'), bajaVehiculo);
router.post('/:id/titulares', requireAuth, requirePermission('titular:editar'), addTitularVehiculo);
router.put('/:id/titulares/cesion', requireAuth, requirePermission('titular:editar'), cederTitularidadVehiculo);

export default router;
