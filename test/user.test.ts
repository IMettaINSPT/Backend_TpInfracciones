import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app';
import { UserModel } from '../src/models/User';
import { PerfilModel } from '../src/models/Perfil';
import { setupTestAuth, TestAuthContext } from './helpers/auth.helper';

describe('ABM de Usuarios y Perfiles Dinámicos - Tests de Integración', () => {
  let auth: TestAuthContext;

  beforeEach(async () => {
    auth = await setupTestAuth();
  });

  // 1. CREACIÓN DE USUARIOS (POST /users)
  describe('POST /users (crearUsuario)', () => {
    it('debe crear un usuario vinculando un perfilId válido y devolver 201 sin contraseña', async () => {
      const res = await request(app).post('/users').set('Authorization', `Bearer ${auth.adminToken}`).send({
        email: 'nuevo.operador@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Operador Nuevo',
        perfilId: auth.administrativoPerfilId,
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toHaveProperty('email', 'nuevo.operador@infracciones.gob.ar');
      expect(res.body.user).not.toHaveProperty('password');

      const usuarioCreado = await UserModel.findOne({ email: 'nuevo.operador@infracciones.gob.ar' });
      expect(usuarioCreado).not.toBeNull();
      expect(usuarioCreado!.perfilId.toString()).toBe(auth.administrativoPerfilId);
    });

    it('debe responder 400 si se envía un perfilId con formato inválido o inexistente', async () => {
      const resInvalido = await request(app).post('/users').set('Authorization', `Bearer ${auth.adminToken}`).send({
        email: 'test1@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Test 1',
        perfilId: 'id-no-valido',
      });
      expect(resInvalido.status).toBe(400);

      const idInexistente = new mongoose.Types.ObjectId().toString();
      const resNoExiste = await request(app).post('/users').set('Authorization', `Bearer ${auth.adminToken}`).send({
        email: 'test2@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Test 2',
        perfilId: idInexistente,
      });
      expect(resNoExiste.status).toBe(400);
    });

    it('debe responder 403 si un inspector intenta crear un usuario', async () => {
      const res = await request(app).post('/users').set('Authorization', `Bearer ${auth.inspectorToken}`).send({
        email: 'intruso@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Intruso',
        perfilId: auth.inspectorPerfilId,
      });

      expect(res.status).toBe(403);
    });
  });

  // 2. LISTADO DE USUARIOS (GET /users)
  describe('GET /users (listarUsuarios)', () => {
    it('debe devolver los usuarios con su perfil poblado y sin contraseña (200)', async () => {
      const res = await request(app).get('/users').set('Authorization', `Bearer ${auth.adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(3);
      expect(res.body[0]).not.toHaveProperty('password');
      expect(res.body[0].perfilId).toHaveProperty('nombre');
    });
  });

  // 3. ACTUALIZACIÓN DE PERFIL DE USUARIO (PATCH /users/:id/perfil)
  describe('PATCH /users/:id/perfil (actualizarPerfilUsuario)', () => {
    it('debe permitir cambiar el perfil de un usuario existente (200)', async () => {
      const res = await request(app).patch(`/users/${auth.inspectorId}/perfil`).set('Authorization', `Bearer ${auth.adminToken}`).send({
        perfilId: auth.administrativoPerfilId,
        motivo: 'Traslado a oficina administrativa',
      });

      expect(res.status).toBe(200);

      const usuarioActualizado = await UserModel.findById(auth.inspectorId);
      expect(usuarioActualizado).not.toBeNull();
      expect(usuarioActualizado!.perfilId.toString()).toBe(auth.administrativoPerfilId);
    });

    it('debe impedir cambiar el perfil del admin general del seeder (400)', async () => {
      const res = await request(app).patch(`/users/${auth.adminId}/perfil`).set('Authorization', `Bearer ${auth.adminToken}`).send({ perfilId: auth.inspectorPerfilId });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('administrador');
    });
  });

  // 4. ELIMINACIÓN DE USUARIOS (DELETE /users/:id)
  describe('DELETE /users/:id (eliminarUsuario)', () => {
    it('debe impedir que el administrador se elimine a sí mismo (400)', async () => {
      const res = await request(app).delete(`/users/${auth.adminId}`).set('Authorization', `Bearer ${auth.adminToken}`).send({ motivo: 'Intento de autoeliminación' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('propia cuenta');
    });

    it('debe impedir eliminar al usuario seeder configurado en el entorno (400)', async () => {
      const otroAdminRes = await request(app).post('/users').set('Authorization', `Bearer ${auth.adminToken}`).send({
        email: 'admin2@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Segundo Admin',
        perfilId: auth.adminPerfilId,
      });
      expect(otroAdminRes.status).toBe(201);

      const loginAdmin2 = await request(app).post('/auth/login').send({ email: 'admin2@infracciones.gob.ar', password: 'Password123!' });

      const res = await request(app).delete(`/users/${auth.adminId}`).set('Authorization', `Bearer ${loginAdmin2.body.token}`).send({ motivo: 'Intento de borrar usuario principal' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('administrador general');
    });
  });

  // 5. SEGREGACIÓN DINÁMICA DE PERMISOS
  describe('PATCH /perfiles/:id/permisos (Segregación dinámica)', () => {
    it('debe revocar el acceso a un endpoint cuando se quita el permiso del perfil y el usuario reingresa', async () => {
      const perfilAuditor = await PerfilModel.create({
        nombre: 'Auditor Temporal',
        descripcion: 'Consulta temporal de usuarios',
        permisos: [auth.permisosMap['panel:administrativo'], auth.permisosMap['usuarios:gestionar']],
        esSistema: false,
      });

      await request(app).post('/users').set('Authorization', `Bearer ${auth.adminToken}`).send({
        email: 'auditor.temp@infracciones.gob.ar',
        password: 'Password123!',
        nombre: 'Auditor Temporal',
        perfilId: perfilAuditor._id.toString(),
      });

      const login1 = await request(app).post('/auth/login').send({ email: 'auditor.temp@infracciones.gob.ar', password: 'Password123!' });
      expect(login1.status).toBe(200);

      const getRes1 = await request(app).get('/users').set('Authorization', `Bearer ${login1.body.token}`);
      expect(getRes1.status).toBe(200);

      const patchRes = await request(app)
        .patch(`/perfiles/${perfilAuditor._id}/permisos`)
        .set('Authorization', `Bearer ${auth.adminToken}`)
        .send({ permisos: [auth.permisosMap['panel:administrativo']] });
      expect(patchRes.status).toBe(200);

      const login2 = await request(app).post('/auth/login').send({ email: 'auditor.temp@infracciones.gob.ar', password: 'Password123!' });
      expect(login2.status).toBe(200);

      const getRes2 = await request(app).get('/users').set('Authorization', `Bearer ${login2.body.token}`);
      expect(getRes2.status).toBe(403);

      await UserModel.deleteOne({ email: 'auditor.temp@infracciones.gob.ar' });
    });
  });
});
