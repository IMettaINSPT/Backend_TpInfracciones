import { Router } from 'express';
import { createVehiculo, getVehiculos, getVehiculoByPatente, getVehiculoById, updateVehiculo, addTitularVehiculo, bajaVehiculo } from '../controller/vehiculoController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePermission } from '../middleware/roleCheck';

const router = Router();

// Consultas (el inspector tiene 'vehiculo:ver' para buscar por patente)
router.get('/patente/:patente', requireAuth, requirePermission('vehiculo:ver'), getVehiculoByPatente);
router.get('/', requireAuth, requirePermission('vehiculo:ver'), getVehiculos);
router.get('/:id', requireAuth, requirePermission('vehiculo:ver'), getVehiculoById);

// Alta, modificación  y baja logica
router.post('/', requireAuth, requirePermission('vehiculo:crear'), createVehiculo);
router.put('/:id', requireAuth, requirePermission('vehiculo:editar'), updateVehiculo);
router.patch('/:id/baja', requireAuth, requirePermission('vehiculo:editar'), bajaVehiculo);

// Vinculación de cotitulares (requiere permiso sobre Titulares)
router.post('/:id/titulares', requireAuth, requirePermission('titular:editar'), addTitularVehiculo);

// Eliminación física (solo si no tiene actas asociadas)
//router.delete('/:id', requireAuth, requirePermission('vehiculo:eliminar'), deleteVehiculo);

export default router;
