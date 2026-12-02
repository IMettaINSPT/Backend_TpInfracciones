import { Router } from 'express';
import { getDeudaPatente, getDeudaTitular, getMetricasPanel } from '../controller/panelController';
import { requireAuth } from '../middleware/requireAuth';
import { requirePermission,requireAnyPermission } from '../middleware/roleCheck';

const router = Router();

router.get('/deuda/patente/:patente', requireAuth, requirePermission('deuda:consultar'), getDeudaPatente);
router.get('/deuda/titular/:titularId', requireAuth, requirePermission('deuda:consultar'), getDeudaTitular);
router.get('/metricas', requireAuth, requireAnyPermission('panel:admin', 'panel:administrativo', 'panel:inspector'), getMetricasPanel);
export default router;
