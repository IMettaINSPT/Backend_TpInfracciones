import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { TipoFaltaModel } from '../src/models/TipoFalta';
import { AuditLogModel } from '../src/models/AuditLog';
import { setupTestAuth, TestAuthContext } from './helpers/auth.helper';

describe('Nomenclador y Tarifario de Tipos de Falta', () => {
  let auth: TestAuthContext;

  beforeEach(async () => {
    auth = await setupTestAuth();
  });

  it('permite crear, listar y actualizar precio/descripción de un tipo de falta con auditoría', async () => {
    // 1. Alta individual
    const resCrear = await request(app)
      .post('/infracciones/tipos-falta')
      .set('Authorization', `Bearer ${auth.adminToken}`)
      .send({
        codigo: 'art-201',
        descripcion: 'Obstrucción de rampa de discapacitados',
        montoTarifario: 75000,
      });

    expect(resCrear.status).toBe(201);
    expect(resCrear.body.codigo).toBe('ART-201');
    const idFalta = resCrear.body._id;

    // 2. Actualización de precio y descripción
    const resEditar = await request(app)
      .put(`/infracciones/tipos-falta/${idFalta}`)
      .set('Authorization', `Bearer ${auth.adminToken}`)
      .send({
        descripcion: 'Obstrucción de rampa accesible (actualizado)',
        montoTarifario: 90000,
        activo: true,
      });

    expect(resEditar.status).toBe(200);
    expect(resEditar.body.montoTarifario).toBe(90000);

    // 3. Listado admin
    const resLista = await request(app)
      .get('/infracciones/tipos-falta/admin')
      .set('Authorization', `Bearer ${auth.adminToken}`);

    expect(resLista.status).toBe(200);
    expect(resLista.body.some((f: { codigo: string }) => f.codigo === 'ART-201')).toBe(true);

    const logs = await AuditLogModel.find({ entidadId: idFalta });
    expect(logs).toHaveLength(2);
  });

  it('procesa importación masiva (upsert) creando nuevos y actualizando precios existentes', async () => {
    await TipoFaltaModel.create({
      codigo: 'ART-101',
      descripcion: 'Exceso de velocidad',
      montoTarifario: 45000,
      activo: true,
    });

    const resMasivo = await request(app)
      .post('/infracciones/tipos-falta/masivo')
      .set('Authorization', `Bearer ${auth.adminToken}`)
      .send({
        items: [
          {
            codigo: 'ART-101',
            descripcion: 'Exceso de velocidad (Tarifa 2026)',
            montoTarifario: 55000,
            activo: true,
          },
          {
            codigo: 'ART-108',
            descripcion: 'Circular por carril exclusivo',
            montoTarifario: 48000,
            activo: true,
          },
        ],
      });

    expect(resMasivo.status).toBe(200);
    expect(resMasivo.body.creados).toBe(1);
    expect(resMasivo.body.actualizados).toBe(1);

    const art101 = await TipoFaltaModel.findOne({ codigo: 'ART-101' });
    expect(art101?.montoTarifario).toBe(55000);
  });

  it('deniega acceso con 403 si un inspector sin permiso faltas:gestionar intenta crear una falta', async () => {
    const res = await request(app)
      .post('/infracciones/tipos-falta')
      .set('Authorization', `Bearer ${auth.inspectorToken}`)
      .send({ codigo: 'ART-999', descripcion: 'Prueba', montoTarifario: 10000 });

    expect(res.status).toBe(403);
  });
});