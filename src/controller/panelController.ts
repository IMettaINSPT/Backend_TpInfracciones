import { Request, Response, NextFunction } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { PanelService } from '../services/PanelService'; // Con P mayúscula coincidente con el archivo físico
import { IFiltroPeriodo } from '../types';
import { usuarioTienePermiso } from '../middleware/roleCheck';
import { InfraccionModel } from '../models/Infraccion';
import { PagoModel } from '../models/Pago';

export const getDeudaPatente = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const patente = req.params.patente as string; // Aserción a string primitivo

    if (!patente || patente.trim() === '') {
      return res.status(400).json({ error: 'Debe ingresar una patente válida' });
    }

    const resultado = await PanelService.obtenerDeudaPorPatente(patente);
    if (!resultado) {
      return res.status(404).json({ error: 'Vehículo no encontrado con esa patente' });
    }

    res.json(resultado);
  } catch (error) {
    next(error);
  }
};

export const getDeudaTitular = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const titularId = req.params.titularId as string; // Aserción limpia a string

    if (!isValidObjectId(titularId)) {
      return res.status(400).json({ error: 'ID de titular inválido' });
    }

    const resultado = await PanelService.obtenerDeudaPorTitular(titularId);
    res.json(resultado);
  } catch (error) {
    next(error);
  }
};

export const getMetricasPanel = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado' });
    }

    const esAdmin = await usuarioTienePermiso(req, 'panel:admin');
    const esAdministrativo = await usuarioTienePermiso(req, 'panel:administrativo');
    const esInspector = await usuarioTienePermiso(req, 'panel:inspector');

    // Si es inspector (y no admin ni administrativo), filtramos todas las métricas por su ID
    const soloInspector = !esAdmin && !esAdministrativo && esInspector;
    const matchBase: Record<string, unknown> = soloInspector ? { inspector: new mongoose.Types.ObjectId(req.user.id) } : {};

    // Fecha límite: últimos 10 días (hoy + 9 días atrás)
    const hace10Dias = new Date();
    hace10Dias.setHours(0, 0, 0, 0);
    hace10Dias.setDate(hace10Dias.getDate() - 9);

    const [actasPorEstado, topFaltas, zonasCriticas, actasPorDia] = await Promise.all([
      InfraccionModel.aggregate([
        { $match: matchBase },
        {
          $group: {
            _id: '$estado',
            cantidad: { $sum: 1 },
            montoAcumulado: { $sum: '$monto' },
          },
        },
      ]),
      InfraccionModel.aggregate([
        { $match: matchBase },
        {
          $group: {
            _id: '$tipoFalta',
            cantidad: { $sum: 1 },
            montoTotal: { $sum: '$monto' },
          },
        },
        { $sort: { cantidad: -1 } },
        { $limit: 5 },
      ]),
      // Zonas críticas solo para el tablero ejecutivo admin
      esAdmin
        ? InfraccionModel.aggregate([
            {
              $group: {
                _id: '$lugar',
                cantidad: { $sum: 1 },
              },
            },
            { $sort: { cantidad: -1 } },
            { $limit: 5 },
          ])
        : Promise.resolve([]),
      // Producción diaria (últimos 10 días) para administrativo e inspector
      InfraccionModel.aggregate([
        {
          $match: {
            ...matchBase,
            fechaHora: { $gte: hace10Dias },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$fechaHora' },
            },
            cantidad: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
      ]),
    ]);

    // Recaudación: solo se calcula si es admin o administrativo
    let recaudacion = {
      totalRecaudado: 0,
      recaudadoTarjeta: 0,
      recaudadoBilletera: 0,
    };

    if (esAdmin || esAdministrativo) {
      const pagosAgg = await PagoModel.aggregate([
        { $match: { estado: 'completado' } },
        {
          $group: {
            _id: '$medioPago',
            total: { $sum: '$montoTotalAbonado' },
          },
        },
      ]);

      const recaudadoTarjeta = pagosAgg.find((p) => p._id === 'tarjeta')?.total ?? 0;
      const recaudadoBilletera = pagosAgg.find((p) => p._id === 'billetera_virtual')?.total ?? 0;

      recaudacion = {
        totalRecaudado: recaudadoTarjeta + recaudadoBilletera,
        recaudadoTarjeta,
        recaudadoBilletera,
      };
    }

    return res.json({
      nivelAcceso: esAdmin ? 'admin' : esAdministrativo ? 'administrativo' : 'inspector',
      actasPorEstado,
      actasPorDia,
      recaudacion,
      estadisticas: {
        topFaltas,
        zonasCriticas,
      },
    });
  } catch (error) {
    console.error('Error en obtenerMetricasPanel:', error);
    return res.status(500).json({ error: 'Error al calcular métricas del panel.' });
  }
};
