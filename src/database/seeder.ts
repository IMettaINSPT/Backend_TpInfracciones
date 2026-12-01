import bcrypt from 'bcrypt';
import { PermisoModel } from '../models/Permiso';
import { PerfilModel } from '../models/Perfil';
import { UserModel } from '../models/User';
import { refrescarCachePermisos } from '../middleware/roleCheck';
import { TipoFaltaModel } from '../models/TipoFalta';
import { TitularModel } from '../models/Titular';
import { VehiculoModel } from '../models/Vehiculo';
import { InfraccionModel } from '../models/Infraccion';

const FALTAS_INICIALES = [
  { codigo: 'ART-101', descripcion: 'Exceso de velocidad', montoTarifario: 45000 },
  { codigo: 'ART-102', descripcion: 'Cruce de semáforo en rojo', montoTarifario: 60000 },
  { codigo: 'ART-103', descripcion: 'Estacionamiento en lugar prohibido / ochava', montoTarifario: 25000 },
  { codigo: 'ART-104', descripcion: 'Conducir sin cinturón de seguridad', montoTarifario: 30000 },
  { codigo: 'ART-105', descripcion: 'Uso de teléfono celular al conducir', montoTarifario: 35000 },
  { codigo: 'ART-106', descripcion: 'Falta de documentación obligatoria / VTV', montoTarifario: 40000 },
];

export const CATALOGO_PERMISOS = [
  // Panel y Deudas
  { codigo: 'panel:ver', nombre: 'Ver panel de control', modulo: 'Panel' },
  { codigo: 'deuda:consultar', nombre: 'Consultar deudas por patente/titular', modulo: 'Panel' },

  // Infracciones
  { codigo: 'infraccion:crear', nombre: 'Labrar actas de infracción', modulo: 'Infracciones' },
  { codigo: 'infraccion:ver', nombre: 'Listar y ver detalle de actas', modulo: 'Infracciones' },
  { codigo: 'infraccion:descargo', nombre: 'Registrar descargos', modulo: 'Infracciones' },
  { codigo: 'infraccion:anular', nombre: 'Anular actas de infracción', modulo: 'Infracciones' },

  // Pagos
  { codigo: 'pago:crear', nombre: 'Registrar cobros de actas', modulo: 'Pagos' },
  { codigo: 'pago:ver', nombre: 'Ver comprobantes e historial de pagos', modulo: 'Pagos' },
  { codigo: 'pago:anular', nombre: 'Anular pagos registrados', modulo: 'Pagos' },

  // Titulares (Padrón)
  { codigo: 'titular:ver', nombre: 'Ver titulares vinculados', modulo: 'Titulares' },
  { codigo: 'titular:crear', nombre: 'Dar de alta titulares', modulo: 'Titulares' },
  { codigo: 'titular:editar', nombre: 'Editar titulares y gestionar titularidades', modulo: 'Titulares' },
  { codigo: 'titular:eliminar', nombre: 'Eliminar titulares sin rodados', modulo: 'Titulares' },

  // Vehículos (Padrón)
  { codigo: 'vehiculo:ver', nombre: 'Consultar listado y detalle de vehículos', modulo: 'Vehículos' },
  { codigo: 'vehiculo:crear', nombre: 'Registrar nuevos vehículos', modulo: 'Vehículos' },
  { codigo: 'vehiculo:editar', nombre: 'Editar vehículos y tramitar bajas (Form. 04)', modulo: 'Vehículos' },
  { codigo: 'vehiculo:eliminar', nombre: 'Eliminar vehículos sin actas', modulo: 'Vehículos' },

  // Administración y Auditoría
  { codigo: 'usuarios:gestionar', nombre: 'Administrar usuarios del sistema', modulo: 'Administración' },
  { codigo: 'perfiles:gestionar', nombre: 'Administrar perfiles y permisos', modulo: 'Administración' },
  { codigo: 'auditoria:ver', nombre: 'Consultar logs de auditoría', modulo: 'Auditoría' },
  { codigo: 'faltas:gestionar', nombre: 'Gestionar nomenclador y precios de faltas', modulo: 'Infracciones' },
];

export const ejecutarSeeder = async () => {
  try {
    // 1. Sincronizamos permisos (crea los que falten sin duplicar)
    for (const item of CATALOGO_PERMISOS) {
      await PermisoModel.updateOne({ codigo: item.codigo }, { $setOnInsert: item }, { upsert: true });
    }
    await refrescarCachePermisos();

    const todosLosPermisos = await PermisoModel.find().lean();
    const idsPorCodigo = (codigos: string[]) => todosLosPermisos.filter((p) => codigos.includes(p.codigo)).map((p) => p._id);

    // 2. Creamos los 3 perfiles base (y sincronizamos permisos si es perfil de sistema)
    const permisosAdminIds = todosLosPermisos.map((p) => p._id);
    const perfilAdmin = await PerfilModel.findOneAndUpdate(
      { nombre: 'Admin del Sistema' },
      {
        $setOnInsert: {
          nombre: 'Admin del Sistema',
          descripcion: 'Acceso total al sistema y configuración',
          esSistema: true,
        },
        $set: { permisos: permisosAdminIds },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const permisosAdministrativoIds = idsPorCodigo([
      'panel:ver',
      'deuda:consultar',
      'infraccion:ver',
      'infraccion:descargo',
      'pago:crear',
      'pago:ver',
      'titular:ver',
      'titular:crear',
      'titular:editar',
      'vehiculo:ver',
      'vehiculo:crear',
      'vehiculo:editar',
    ]);
    const perfilAdministrativo = await PerfilModel.findOneAndUpdate(
      { nombre: 'Administrativo' },
      {
        $setOnInsert: {
          nombre: 'Administrativo',
          descripcion: 'Gestión de oficina, caja, descargos y padrón',
          esSistema: true,
        },
        $set: { permisos: permisosAdministrativoIds },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const permisosInspectorIds = idsPorCodigo(['infraccion:crear', 'vehiculo:ver']);
    const perfilInspector = await PerfilModel.findOneAndUpdate(
      { nombre: 'Inspector' },
      {
        $setOnInsert: {
          nombre: 'Inspector',
          descripcion: 'Operativo en vía pública y labrado de actas',
          esSistema: true,
        },
        $set: { permisos: permisosInspectorIds },
      },
      { upsert: true, returnDocument: 'after' }
    );

    // 3. Creamos los usuarios iniciales si no existen
    const seedEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@infracciones.gob.ar').trim().toLowerCase();
    const seedPass = process.env.SEED_ADMIN_PASSWORD || 'Admin1234!';
    const defaultHashedPass = await bcrypt.hash('Admin123!', 10);

    const adminExistente = await UserModel.findOne({ email: seedEmail });
    if (!adminExistente) {
      const hashedPassword = await bcrypt.hash(seedPass, 10);
      await UserModel.create({
        email: seedEmail,
        password: hashedPassword,
        nombre: 'Administrador General',
        perfilId: perfilAdmin._id,
      });
      console.log(`[Seeder] Usuario administrador creado: ${seedEmail}`);
    }

    const adminisEmail = 'operador@infracciones.gob.ar';
    const adminisExistente = await UserModel.findOne({ email: adminisEmail });
    if (!adminisExistente) {
      await UserModel.create({
        email: adminisEmail,
        password: defaultHashedPass,
        nombre: 'Operador Administrativo',
        perfilId: perfilAdministrativo._id,
      });
    }

    const inspectorEmail = 'inspector@infracciones.gob.ar';
    let inspectorUsuario = await UserModel.findOne({ email: inspectorEmail });
    if (!inspectorUsuario) {
      inspectorUsuario = await UserModel.create({
        email: inspectorEmail,
        password: defaultHashedPass,
        nombre: 'Inspector Calle 01',
        perfilId: perfilInspector._id,
      });
    }

    // 4. Nomenclador de Tipos de Falta
    for (const falta of FALTAS_INICIALES) {
      await TipoFaltaModel.updateOne({ codigo: falta.codigo }, { $setOnInsert: { ...falta, activo: true } }, { upsert: true });
    }

    // 5. Titulares de prueba (Persona Física y Persona Jurídica)
    const titular1 = await TitularModel.findOneAndUpdate(
      { dni: '30111222' },
      {
        $setOnInsert: {
          esPersonaJuridica: false,
          cuit: '20-30111222-7',
          nombre: 'Carlos',
          apellido: 'Pérez',
          dni: '30111222',
          domicilio: 'Av. Corrientes 1234, CABA',
          email: 'carlos.perez@demo.com',
          telefono: '1144556677',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const titular2 = await TitularModel.findOneAndUpdate(
      { dni: '27333444' },
      {
        $setOnInsert: {
          esPersonaJuridica: false,
          cuit: '27-27333444-3',
          nombre: 'María',
          apellido: 'Gómez',
          dni: '27333444',
          domicilio: 'Av. Santa Fe 2450, CABA',
          email: 'maria.gomez@demo.com',
          telefono: '1155667788',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const titularEmpresa = await TitularModel.findOneAndUpdate(
      { cuit: '30-71234567-9' },
      {
        $setOnInsert: {
          esPersonaJuridica: true,
          cuit: '30-71234567-9',
          nombre: 'Logística Sur S.A.',
          domicilio: 'Av. Vélez Sarsfield 890, CABA',
          email: 'flota@logisticasur.com.ar',
          telefono: '1143001122',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    // 6. Vehículos asociados (con estado 'activo' por defecto)
    const vehiculo1 = await VehiculoModel.findOneAndUpdate(
      { patente: 'AA123BB' },
      {
        $setOnInsert: {
          patente: 'AA123BB',
          marca: 'Fiat',
          modelo: 'Cronos',
          anio: 2023,
          estado: 'activo',
          titulares: [
            {
              titular: titular1._id,
              porcentajeTitularidad: 100,
              fechaAltaRegistro: new Date('2023-03-15'),
            },
          ],
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const vehiculo2 = await VehiculoModel.findOneAndUpdate(
      { patente: 'AF456CD' },
      {
        $setOnInsert: {
          patente: 'AF456CD',
          marca: 'Volkswagen',
          modelo: 'Nivus',
          anio: 2024,
          estado: 'activo',
          titulares: [
            {
              titular: titular2._id,
              porcentajeTitularidad: 50,
              fechaAltaRegistro: new Date('2024-01-10'),
            },
            {
              titular: titular1._id,
              porcentajeTitularidad: 50,
              fechaAltaRegistro: new Date('2024-01-10'),
            },
          ],
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const vehiculo3 = await VehiculoModel.findOneAndUpdate(
      { patente: 'AE789FG' },
      {
        $setOnInsert: {
          patente: 'AE789FG',
          marca: 'Toyota',
          modelo: 'Hilux',
          anio: 2022,
          estado: 'activo',
          titulares: [
            {
              titular: titularEmpresa._id,
              porcentajeTitularidad: 100,
              fechaAltaRegistro: new Date('2022-08-20'),
            },
          ],
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    // 7. Actas de Infracción existentes para probar listado y detalle
    const actasDemo = [
      {
        numeroActa: 'ACTA-2026-100001-1111',
        codigoBarras: '0442026100001111100045000',
        vehiculo: vehiculo1._id,
        tipoFalta: 'Exceso de velocidad',
        lugar: 'Av. Libertador 4500',
        fechaHora: new Date('2026-11-20T10:30:00.000Z'),
        monto: 45000,
        estado: 'pendiente',
        inspector: inspectorUsuario._id,
      },
      {
        numeroActa: 'ACTA-2026-100002-2222',
        codigoBarras: '0442026100002222200060000',
        vehiculo: vehiculo2._id,
        tipoFalta: 'Cruce de semáforo en rojo',
        lugar: 'Av. Corrientes y Callao',
        fechaHora: new Date('2026-11-22T15:15:00.000Z'),
        monto: 60000,
        estado: 'en descargo',
        motivoDescargo: 'Semáforo intermitente por corte de energía en la intersección.',
        inspector: inspectorUsuario._id,
      },
      {
        numeroActa: 'ACTA-2026-100003-3333',
        codigoBarras: '0442026100003333300025000',
        vehiculo: vehiculo3._id,
        tipoFalta: 'Estacionamiento en lugar prohibido / ochava',
        lugar: 'Av. 9 de Julio 1200',
        fechaHora: new Date('2026-11-25T09:00:00.000Z'),
        monto: 25000,
        estado: 'pendiente',
        inspector: inspectorUsuario._id,
      },
    ];

    for (const acta of actasDemo) {
      await InfraccionModel.updateOne({ numeroActa: acta.numeroActa }, { $setOnInsert: acta }, { upsert: true });
    }

    console.log('[Seeder] Datos base y set de demostración sincronizados correctamente.');
  } catch (error) {
    console.error('[Seeder] Error al inicializar datos base:', error);
  }
};
