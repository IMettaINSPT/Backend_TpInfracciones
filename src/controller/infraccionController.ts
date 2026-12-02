import { Request, Response, NextFunction } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { InfraccionModel } from '../models/Infraccion';
import { VehiculoModel } from '../models/Vehiculo';
import { registrarAuditoria } from '../services/AuditService';
import { TipoFaltaModel } from '../models/TipoFalta';
import { usuarioTienePermiso } from '../middleware/roleCheck';
// Generador de identificadores únicos para el acta y código de barras
const getIdentifieres = (monto: number) => {
  const timestamp = Date.now().toString().slice(-6);
  const random = Math.floor(1000 + Math.random() * 9000);
  const numeroActa = `ACTA-2026-${timestamp}-${random}`;
  const codigoBarras = `0442026${timestamp}${random}${Math.round(monto).toString().padStart(8, '0')}`;
  return { numeroActa, codigoBarras };
};

export const generarInfraccion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { vehiculo, tipoFalta, lugar, fechaHora } = req.body || {};

    if (!vehiculo || !isValidObjectId(vehiculo)) {
      return res.status(400).json({ error: 'Debe especificar un ID de vehículo válido' });
    }

    const vehiculoExiste = await VehiculoModel.findById(vehiculo);
    if (!vehiculoExiste) {
      return res.status(404).json({ error: 'El vehículo especificado no existe' });
    }

    if (!tipoFalta || typeof tipoFalta !== 'string' || tipoFalta.trim() === '') {
      return res.status(400).json({ error: 'El tipo de falta es obligatorio' });
    }

    // Buscar el tipo de falta activo en el nomenclador (admite tanto _id como descripción)
    const terminoFalta = tipoFalta.trim();
    const filtroFalta = isValidObjectId(terminoFalta) ? { _id: terminoFalta, activo: true } : { descripcion: terminoFalta, activo: true };

    const tipoFaltaDoc = await TipoFaltaModel.findOne(filtroFalta);
    if (!tipoFaltaDoc) {
      return res.status(400).json({ error: 'El tipo de falta especificado no existe o no está activo' });
    }

    if (!lugar || typeof lugar !== 'string' || lugar.trim() === '') {
      return res.status(400).json({ error: 'El lugar de la infracción es obligatorio' });
    }

    const montoDeterminado = tipoFaltaDoc.montoTarifario;
    const { numeroActa, codigoBarras } = getIdentifieres(montoDeterminado);

    const nuevaInfraccion = await InfraccionModel.create({
      numeroActa,
      codigoBarras,
      vehiculo,
      tipoFalta: tipoFaltaDoc.descripcion,
      lugar: lugar.trim(),
      monto: montoDeterminado,
      fechaHora: fechaHora ? new Date(fechaHora) : undefined,
      estado: 'pendiente',
      inspector: req.user?.id,
    });

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: nuevaInfraccion._id.toString(),
        accion: 'CREACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosNuevos: nuevaInfraccion.toObject(),
        motivo: `Labrado de acta N° ${numeroActa}`,
        ip: req.ip,
      });
    }

    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const urlPago = `${baseUrl}/pagos/${nuevaInfraccion.numeroActa}`;

    res.status(201).json({
      message: 'Acta de infracción labrada exitosamente',
      infraccion: {
        ...nuevaInfraccion.toObject(),
        urlPago,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const generarDescargo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { motivoDescargo } = req.body || {};

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    if (!motivoDescargo || motivoDescargo.trim() === '') {
      return res.status(400).json({ error: 'El motivo del descargo es obligatorio' });
    }

    const acta = await InfraccionModel.findById(id);
    if (!acta) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    if (acta.estado === 'pagada') {
      return res.status(400).json({ error: 'No se puede ingresar un descargo sobre un acta ya abonada' });
    }

    if (acta.estado === 'anulada') {
      return res.status(400).json({ error: 'No se puede ingresar un descargo sobre un acta anulada' });
    }

    const snapshotAnterior = acta.toObject();

    acta.estado = 'en descargo';
    acta.motivoDescargo = motivoDescargo.trim();
    await acta.save();

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: acta._id.toString(),
        accion: 'CAMBIO_ESTADO',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: acta.toObject(),
        motivo: `Descargo interpuesto por el titular: ${motivoDescargo.trim()}`,
        ip: req.ip,
      });
    }

    res.json({ message: 'Descargo registrado exitosamente', infraccion: acta });
  } catch (error) {
    next(error);
  }
};

export const anularInfraccion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body || {};

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    if (!motivo || motivo.trim() === '') {
      return res.status(400).json({ error: 'El motivo de anulación es obligatorio' });
    }

    const acta = await InfraccionModel.findById(id);
    if (!acta) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    if (acta.estado === 'pagada') {
      return res.status(400).json({ error: 'No se puede anular un acta que ya fue abonada' });
    }

    const snapshotAnterior = acta.toObject();

    acta.estado = 'anulada';
    await acta.save();

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: acta._id.toString(),
        accion: 'CAMBIO_ESTADO',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: acta.toObject(),
        motivo: `Anulación de acta: ${motivo.trim()}`,
        ip: req.ip,
      });
    }

    res.json({ message: 'Acta anulada exitosamente', infraccion: acta });
  } catch (error) {
    next(error);
  }
};

export const obtenerInfraccionPorId = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    const acta = await InfraccionModel.findById(id).populate('vehiculo', 'patente marca modelo').populate('inspector', 'nombre email');

    if (!acta) {
      return res.status(404).json({ error: 'Infracción no encontrada' });
    }

    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const urlPago = `${baseUrl}/pagos/${acta.numeroActa}`;

    res.json({
      ...acta.toObject(),
      urlPago,
    });
  } catch (error) {
    next(error);
  }
};

export const obtenerInfraccionPorCodigoBarras = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const codigoParam = req.params.codigo;
    const codigo = Array.isArray(codigoParam) ? codigoParam[0] : codigoParam;

    if (!codigo || codigo.trim() === '') {
      return res.status(400).json({ error: 'Código de barras no provisto' });
    }

    const acta = await InfraccionModel.findOne({ codigoBarras: codigo.trim() }).populate('vehiculo', 'patente marca modelo').populate('inspector', 'nombre email');

    if (!acta) {
      return res.status(404).json({ error: 'Infracción no encontrada para el código provisto' });
    }

    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const urlPago = `${baseUrl}/pagos/${acta.numeroActa}`;

    res.json({
      ...acta.toObject(),
      urlPago,
    });
  } catch (error) {
    next(error);
  }
};

export const listarInfracciones = async (req: Request, res: Response) => {
  try {
    const filtro: Record<string, unknown> = {};

    // Filtros opcionales que vengan por query (ej. ?estado=pendiente)
    if (req.query.estado) {
      filtro.estado = req.query.estado;
    }

    // Verificar si el usuario tiene permiso de lectura global ('infraccion:ver')
    const tieneVerGlobal = await usuarioTienePermiso(req, 'infraccion:ver');

    if (!tieneVerGlobal) {
      if (!req.user) {
        return res.status(401).json({ error: 'No autenticado' });
      }
      // en el caso de un inspector, solo va a ver sus propias infracciones.
      filtro.inspector = req.user.id;
    } else if (req.query.inspector && typeof req.query.inspector === 'string') {
     // sino es inspector puede filtrar por inspector si se pasa como query param
      filtro.inspector = req.query.inspector;
    }

    const infracciones = await InfraccionModel.find(filtro).populate('vehiculo', 'patente marca modelo anio').populate('inspector', 'nombre email').sort({ fechaHora: -1 });
    return res.json(infracciones);
  } catch (error) {
    return res.status(500).json({ error: 'Error al obtener las infracciones.' });
  }
};

export const obtenerTiposFalta = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const tiposFalta = await TipoFaltaModel.find({ activo: true })
      .select('_id codigo descripcion') // Excluye montoTarifario
      .sort({ codigo: 1 })
      .lean();

    res.json(tiposFalta);
  } catch (error) {
    next(error);
  }
};

// Catálogo completo con montos para administración
export const listarTiposFaltaAdmin = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const faltas = await TipoFaltaModel.find().sort({ codigo: 1 }).lean();
    res.json(faltas);
  } catch (error) {
    next(error);
  }
};

// Alta individual de tipo de falta
export const crearTipoFalta = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { codigo, descripcion, montoTarifario, activo = true } = req.body || {};

    if (!codigo?.trim() || !descripcion?.trim() || Number(montoTarifario) <= 0) {
      return res.status(400).json({
        error: 'Código, descripción y monto tarifario mayor a 0 son obligatorios',
      });
    }

    const codigoNorm = codigo.trim().toUpperCase();
    const existente = await TipoFaltaModel.findOne({ codigo: codigoNorm });
    if (existente) {
      return res.status(400).json({ error: `Ya existe una falta registrada con el código ${codigoNorm}` });
    }

    const nuevaFalta = await TipoFaltaModel.create({
      codigo: codigoNorm,
      descripcion: descripcion.trim(),
      montoTarifario: Number(montoTarifario),
      activo: Boolean(activo),
    });

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: nuevaFalta._id.toString(),
        accion: 'CREACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosNuevos: nuevaFalta.toObject(),
        motivo: `Alta de tipo de falta ${codigoNorm} ($${nuevaFalta.montoTarifario})`,
        ip: req.ip,
      });
    }

    res.status(201).json(nuevaFalta);
  } catch (error) {
    next(error);
  }
};

// Actualización individual de precio, descripción o estado
export const actualizarTipoFalta = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };
    const { descripcion, montoTarifario, activo } = req.body || {};

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Tipo de falta no encontrado' });
    }

    const falta = await TipoFaltaModel.findById(id);
    if (!falta) {
      return res.status(404).json({ error: 'Tipo de falta no encontrado' });
    }

    const snapshotAnterior = falta.toObject();

    if (descripcion !== undefined) {
      if (!String(descripcion).trim()) {
        return res.status(400).json({ error: 'La descripción no puede estar vacía' });
      }
      falta.descripcion = String(descripcion).trim();
    }

    if (montoTarifario !== undefined) {
      const montoNum = Number(montoTarifario);
      if (Number.isNaN(montoNum) || montoNum <= 0) {
        return res.status(400).json({ error: 'El monto tarifario debe ser mayor a 0' });
      }
      falta.montoTarifario = montoNum;
    }

    if (typeof activo === 'boolean') {
      falta.activo = activo;
    }

    await falta.save();

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: falta._id.toString(),
        accion: 'MODIFICACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: falta.toObject(),
        motivo: `Actualización de tipo de falta ${falta.codigo}`,
        ip: req.ip,
      });
    }

    res.json(falta);
  } catch (error) {
    next(error);
  }
};

// Alta y actualización masiva por lote (desde Excel)
export const importarTiposFaltaMasivo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { items } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Debe enviar al menos un registro válido para importar' });
    }

    const loteNormalizado = items.map((item, index) => {
      const codigo = String(item?.codigo ?? '')
        .trim()
        .toUpperCase();
      const descripcion = String(item?.descripcion ?? '').trim();
      const montoTarifario = Number(item?.montoTarifario);
      const activo = item?.activo === undefined ? true : Boolean(item.activo);

      if (!codigo || !descripcion || Number.isNaN(montoTarifario) || montoTarifario <= 0) {
        throw {
          status: 400,
          message: `Fila ${index + 1} inválida (${codigo || 'SIN CÓDIGO'}): verifique descripción y monto mayor a 0`,
        };
      }

      return { codigo, descripcion, montoTarifario, activo };
    });

    let creados = 0;
    let actualizados = 0;

    for (const fila of loteNormalizado) {
      const resultado = await TipoFaltaModel.updateOne(
        { codigo: fila.codigo },
        {
          $set: {
            descripcion: fila.descripcion,
            montoTarifario: fila.montoTarifario,
            activo: fila.activo,
          },
        },
        { upsert: true }
      );

      if (resultado.upsertedCount > 0) creados++;
      else actualizados++;
    }

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Infraccion',
        entidadId: 'NOMENCLADOR_MASIVO',
        accion: 'MODIFICACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosNuevos: { totalProcesados: loteNormalizado.length, creados, actualizados },
        motivo: `Actualización masiva de nomenclador: ${creados} creados, ${actualizados} actualizados`,
        ip: req.ip,
      });
    }

    res.json({
      message: `Importación completada: ${creados} nuevos y ${actualizados} actualizados.`,
      creados,
      actualizados,
    });
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'status' in error && 'message' in error) {
      const errValidacion = error as { status: number; message: string };
      return res.status(errValidacion.status).json({ error: errValidacion.message });
    }
    next(error);
  }
};
