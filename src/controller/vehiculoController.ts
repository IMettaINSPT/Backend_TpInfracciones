import { Request, Response, NextFunction } from 'express';
import { isValidObjectId } from 'mongoose';
import { VehiculoModel } from '../models/Vehiculo';
import { TitularModel } from '../models/Titular';
import { InfraccionModel } from '../models/Infraccion';
import { registrarAuditoria } from '../services/AuditService';
import { ITitularVinculado } from '../types';
import { Types } from 'mongoose';

export const createVehiculo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { patente, marca, modelo, anio, titulares } = req.body || {};

    if (!patente || !marca || !modelo || !anio) {
      return res.status(400).json({ error: 'Patente, marca, modelo y año son obligatorios' });
    }

    const patenteNormalizada = patente.trim().toUpperCase();
    const existePatente = await VehiculoModel.findOne({
      patente: patenteNormalizada,
    });
    if (existePatente) {
      return res.status(400).json({ error: 'Ya existe un vehículo registrado con esa patente' });
    }

    // Validar titulares si vienen definidos en el payload inicial
    const titularesProcesados = [];
    if (Array.isArray(titulares) && titulares.length > 0) {
      for (const t of titulares) {
        if (!t.titular || !isValidObjectId(t.titular)) {
          return res.status(400).json({ error: 'ID de titular inválido en la lista' });
        }
        const existeTitular = await TitularModel.findById(t.titular);
        if (!existeTitular) {
          return res.status(404).json({ error: `El titular con ID ${t.titular} no existe` });
        }
        titularesProcesados.push({
          titular: t.titular,
          porcentajeTitularidad: t.porcentajeTitularidad || 100,
          fechaAltaRegistro: new Date(),
        });
      }
    }

    const nuevoVehiculo = await VehiculoModel.create({
      patente: patenteNormalizada,
      marca: marca.trim(),
      modelo: modelo.trim(),
      anio: Number(anio),
      titulares: titularesProcesados,
    });

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Vehiculo' as any,
        entidadId: nuevoVehiculo._id.toString(),
        accion: 'CREACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosNuevos: nuevoVehiculo.toObject(),
        motivo: `Alta de vehículo dominio ${patenteNormalizada}`,
        ip: req.ip,
      });
    }

    res.status(201).json({
      message: 'Vehículo registrado exitosamente',
      vehiculo: nuevoVehiculo,
    });
  } catch (error) {
    next(error);
  }
};
export const getVehiculos = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { busqueda, marca } = req.query;
    const filtro: Record<string, any> = {};

    if (marca && typeof marca === 'string') {
      filtro.marca = { $regex: marca.trim(), $options: 'i' };
    }

    if (busqueda && typeof busqueda === 'string') {
      filtro.$or = [{ patente: { $regex: busqueda.trim().toUpperCase(), $options: 'i' } }, { modelo: { $regex: busqueda.trim(), $options: 'i' } }];
    }

    const vehiculos = await VehiculoModel.find(filtro).populate('titulares.titular', 'nombre apellido dni cuit esPersonaJuridica email').sort({ createdAt: -1 });

    res.json(vehiculos);
  } catch (error) {
    next(error);
  }
};
export const getVehiculoByPatente = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { patente } = req.params as { patente: string };

    if (!patente || patente.trim() === '') {
      return res.status(400).json({ error: 'Debe ingresar una patente válida' });
    }

    const vehiculo = await VehiculoModel.findOne({
      patente: patente.trim().toUpperCase(),
    }).populate({
      path: 'titulares.titular',
      select: 'nombre apellido dni cuit esPersonaJuridica domicilio email telefono',
    });

    if (!vehiculo) {
      return res.status(404).json({ error: 'Vehículo no encontrado para la patente especificada' });
    }

    if (vehiculo.estado === 'baja') {
      return res.status(400).json({
        error: `El vehículo patente ${vehiculo.patente} no se encuentra activo`,
      });
    }

    const vehiculoObj = vehiculo.toObject();

    // Filtramos titulares que están vigentes (sin fecha de baja)
    const titularesVigentes = (vehiculoObj.titulares || []).filter((item: any) => !item.fechaBajaRegistro && item);

    res.json({
      ...vehiculoObj,
      titularesVigentes,
    });
  } catch (error) {
    next(error);
  }
};
export const getVehiculoById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }

    const vehiculo = await VehiculoModel.findById(id).populate({
      path: 'titulares.titular',
      select: 'nombre apellido dni cuit esPersonaJuridica domicilio email telefono',
    });

    if (!vehiculo) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }

    res.json(vehiculo);
  } catch (error) {
    next(error);
  }
};
export const updateVehiculo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }

    const vehiculo = await VehiculoModel.findById(id);
    if (!vehiculo) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }

    const snapshotAnterior = vehiculo.toObject();
    const { marca, modelo, anio } = req.body || {};

    if (marca) vehiculo.marca = marca.trim();
    if (modelo) vehiculo.modelo = modelo.trim();
    if (anio) vehiculo.anio = Number(anio);

    await vehiculo.save();

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Vehiculo' as any,
        entidadId: id,
        accion: 'MODIFICACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: vehiculo.toObject(),
        motivo: `Actualización de datos del vehículo ${vehiculo.patente}`,
        ip: req.ip,
      });
    }

    res.json({ message: 'Vehículo actualizado exitosamente', vehiculo });
  } catch (error) {
    next(error);
  }
};
//ante baja se hace un formulario 04
export const bajaVehiculo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };
    const { causalBaja, detalleCausal, declaraSinDeudasNiGravamenes, observaciones } = req.body || {};

    if (!isValidObjectId(id)) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }
    if (!causalBaja?.trim() || !detalleCausal?.trim()) {
      return res.status(400).json({
        error: 'La causal y el detalle del Formulario 04 son obligatorios',
      });
    }
    if (declaraSinDeudasNiGravamenes !== true) {
      return res.status(400).json({ error: 'Debe confirmar la Declaración Jurada del Rubro G' });
    }

    const vehiculo = await VehiculoModel.findById(id);
    if (!vehiculo) {
      return res.status(404).json({ error: 'Vehículo no encontrado' });
    }
    if (vehiculo.estado === 'baja') {
      return res.status(400).json({
        error: 'El vehículo ya se encuentra dado de baja en el registro',
      });
    }

    const actasImpagas = await InfraccionModel.find({
      vehiculo: vehiculo._id,
      estado: { $in: ['pendiente', 'notificada', 'en descargo'] },
    }).select('numeroActa monto estado');

    if (actasImpagas.length > 0) {
      const deudaTotal = actasImpagas.reduce((acc, a) => acc + a.monto, 0);
      return res.status(400).json({
        error: `No se puede tramitar la baja : el vehiculo patente ${vehiculo.patente} registra ${actasImpagas.length} infracción(es) impaga(s) por un total de $${deudaTotal}`,
      });
    }

    const snapshotAnterior = vehiculo.toObject();
    const fechaBaja = new Date();

    // Cese automático de todos los titulares vigentes
    vehiculo.titulares.forEach((t: ITitularVinculado) => {
      if (!t.fechaBajaRegistro) {
        t.fechaBajaRegistro = fechaBaja;
      }
    });

    vehiculo.estado = 'baja';
    vehiculo.datosBaja = {
      causalBaja: causalBaja.trim(),
      detalleCausal: detalleCausal.trim(),
      declaraSinDeudasNiGravamenes: true,
      observaciones: observaciones?.trim() || undefined,
      fechaBaja,
      registradoPor: new Types.ObjectId(req.user!.id),
    };

    await vehiculo.save();
    await vehiculo.populate('titulares.titular', 'nombre apellido dni cuit esPersonaJuridica domicilio email');

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Vehiculo',
        entidadId: id,
        accion: 'CAMBIO_ESTADO',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: vehiculo.toObject(),
        motivo: `Baja registral Formulario 04 (${causalBaja}): ${detalleCausal}`,
        ip: req.ip,
      });
    }

    res.json({
      message: 'Baja de automotor (Formulario 04) registrada y titularidades cerradas exitosamente',
      vehiculo,
    });
  } catch (error) {
    next(error);
  }
};
// 6. POST /vehiculos/:id/titulares -> Asignar nuevo cotitular (con ajuste opcional de % existentes y validación <= 100%)
export const addTitularVehiculo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };
    const { titularId, porcentajeTitularidad, ajustesPorcentajes } = req.body as {
      titularId?: string;
      porcentajeTitularidad?: number;
      ajustesPorcentajes?: Array<{ titularId: string; porcentajeTitularidad: number }>;
    };

    if (!isValidObjectId(id) || !titularId || !isValidObjectId(titularId)) {
      return res.status(400).json({ error: 'IDs de vehículo o titular inválidos' });
    }

    const [vehiculo, titular] = await Promise.all([
      VehiculoModel.findById(id),
      TitularModel.findById(titularId),
    ]);

    if (!vehiculo) return res.status(404).json({ error: 'Vehículo no encontrado' });
    if (!titular) return res.status(404).json({ error: 'Titular no encontrado' });
    if (vehiculo.estado === 'baja') {
      return res.status(400).json({ error: 'No se pueden asignar titulares a un vehículo dado de baja' });
    }

    const vigentes = vehiculo.titulares.filter((t: ITitularVinculado) => !t.fechaBajaRegistro);
    if (vigentes.some((t: ITitularVinculado) => t.titular.toString() === titularId)) {
      return res.status(400).json({ error: 'El titular ya se encuentra asignado y vigente en este vehículo' });
    }

    const nuevoPct = porcentajeTitularidad !== undefined ? Number(porcentajeTitularidad) : 100;
    if (nuevoPct <= 0 || nuevoPct > 100) {
      return res.status(400).json({ error: 'El porcentaje de titularidad debe estar entre 1% y 100%' });
    }

    const snapshotAnterior = vehiculo.toObject();

    if (Array.isArray(ajustesPorcentajes)) {
      for (const ajuste of ajustesPorcentajes) {
        const reg = vigentes.find((t: ITitularVinculado) => t.titular.toString() === ajuste.titularId);
        if (reg) {
          const pct = Number(ajuste.porcentajeTitularidad);
          if (pct <= 0 || pct > 100) {
            return res.status(400).json({ error: 'Todos los porcentajes deben estar entre 1% y 100%' });
          }
          reg.porcentajeTitularidad = pct;
        }
      }
    }

    const sumaExistentes = vigentes.reduce((acc: number, t: ITitularVinculado) => acc + t.porcentajeTitularidad, 0);
    if (sumaExistentes + nuevoPct > 100) {
      return res.status(400).json({
        error: `La suma total de titularidad (${sumaExistentes + nuevoPct}%) no puede superar el 100%. Ajuste los porcentajes actuales primero.`,
      });
    }

    vehiculo.titulares.push({
      titular: titular._id,
      porcentajeTitularidad: nuevoPct,
      fechaAltaRegistro: new Date(),
    });

    await vehiculo.save();

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Vehiculo',
        entidadId: id,
        accion: 'MODIFICACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: vehiculo.toObject(),
        motivo: `Asignación de titular ${titular.nombre} (${nuevoPct}%) al vehículo ${vehiculo.patente}`,
        ip: req.ip,
      });
    }

    res.json({ message: 'Titular asignado exitosamente', vehiculo });
  } catch (error) {
    next(error);
  }
};

// 7. PUT /vehiculos/:id/titulares/cesion -> Redistribuir porcentajes existentes o ceder titularidad (suma = 100%)
export const cederTitularidadVehiculo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params as { id: string };
    const { titularCedenteId, motivo, composicion } = req.body as {
      titularCedenteId?: string;
      motivo?: string;
      composicion?: Array<{ titularId: string; porcentajeTitularidad: number }>;
    };

    if (!isValidObjectId(id) || !Array.isArray(composicion) || composicion.length === 0) {
      return res.status(400).json({ error: 'Debe indicar la composición de titulares del vehículo' });
    }

    const sumaTotal = composicion.reduce((acc, item) => acc + Number(item.porcentajeTitularidad || 0), 0);
    if (sumaTotal !== 100) {
      return res.status(400).json({ error: `La suma de porcentajes debe ser exactamente 100% (actual: ${sumaTotal}%)` });
    }

    const vehiculo = await VehiculoModel.findById(id);
    if (!vehiculo) return res.status(404).json({ error: 'Vehículo no encontrado' });
    if (vehiculo.estado === 'baja') {
      return res.status(400).json({ error: 'No se puede modificar titulares de un vehículo dado de baja' });
    }

    const snapshotAnterior = vehiculo.toObject();
    const ahora = new Date();

    if (titularCedenteId) {
      const cedente = vehiculo.titulares.find(
        (t: ITitularVinculado) => t.titular.toString() === titularCedenteId && !t.fechaBajaRegistro
      );
      if (!cedente) return res.status(400).json({ error: 'El titular cedente no se encuentra vigente en el vehículo' });
      cedente.fechaBajaRegistro = ahora;
    }

    for (const item of composicion) {
      if (!isValidObjectId(item.titularId)) {
        return res.status(400).json({ error: 'ID de titular inválido en la composición' });
      }
      const pct = Number(item.porcentajeTitularidad);
      if (pct <= 0 || pct > 100) {
        return res.status(400).json({ error: 'Cada porcentaje debe estar entre 1% y 100%' });
      }

      const existente = vehiculo.titulares.find(
        (t: ITitularVinculado) => t.titular.toString() === item.titularId && !t.fechaBajaRegistro
      );
      if (existente) {
        existente.porcentajeTitularidad = pct;
      } else {
        vehiculo.titulares.push({
          titular: new Types.ObjectId(item.titularId),
          porcentajeTitularidad: pct,
          fechaAltaRegistro: ahora,
        });
      }
    }

    await vehiculo.save();
    await vehiculo.populate('titulares.titular', 'nombre apellido dni cuit esPersonaJuridica domicilio email telefono');

    if (req.user?.id) {
      await registrarAuditoria({
        entidad: 'Vehiculo',
        entidadId: id,
        accion: 'MODIFICACION',
        usuarioId: new Types.ObjectId(req.user.id),
        datosAnteriores: snapshotAnterior,
        datosNuevos: vehiculo.toObject(),
        motivo: motivo?.trim() || 'Actualización / redistribución de porcentajes de titularidad',
        ip: req.ip,
      });
    }

    res.json({
      message: titularCedenteId
        ? 'Cesión y nuevos porcentajes registrados correctamente'
        : 'Porcentajes de titularidad actualizados correctamente',
      vehiculo,
    });
  } catch (error) {
    next(error);
  }
};