import { Schema, model } from 'mongoose';
import { ITipoFalta } from '../types';

const tipoFaltaSchema = new Schema<ITipoFalta>(
  {
    codigo: { type: String, required: true, unique: true, uppercase: true, trim: true },
    descripcion: { type: String, required: true, trim: true },
    montoTarifario: { type: Number, required: true, min: 0.01 },
    activo: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const TipoFaltaModel = model<ITipoFalta>('TipoFalta', tipoFaltaSchema);
