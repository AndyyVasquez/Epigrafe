import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE } from '../auth.service';

export type TipoEvento = 'club_lectura' | 'taller' | 'presentacion' | 'lectura' | 'musica' | 'cine' | 'otro';

export interface Evento {
  id: number;
  titulo: string;
  descripcion: string;
  tipo: TipoEvento;
  fecha: string;        // YYYY-MM-DD
  hora_inicio: string;  // HH:MM
  hora_fin: string | null;
  lugar: string;
  libro: string | null;
  autor_libro: string | null;
  cupo: number | null;
  precio: number | string;
  imagen: string | null;
  publicado: boolean;
  inscritos: number;
}

export type EventoFormulario = Omit<Evento, 'id' | 'inscritos'>;

export interface Inscripcion {
  id: number;
  nombre: string;
  correo: string;
  creado_en: string;
}

export const TIPOS_EVENTO: { valor: TipoEvento; etiqueta: string }[] = [
  { valor: 'club_lectura', etiqueta: 'Club de lectura' },
  { valor: 'taller', etiqueta: 'Taller' },
  { valor: 'presentacion', etiqueta: 'Presentación' },
  { valor: 'lectura', etiqueta: 'Lectura / Poesía' },
  { valor: 'musica', etiqueta: 'Música' },
  { valor: 'cine', etiqueta: 'Cine club' },
  { valor: 'otro', etiqueta: 'Otro' },
];

export const etiquetaTipo = (tipo: string) =>
  TIPOS_EVENTO.find((t) => t.valor === tipo)?.etiqueta ?? 'Evento';

/** Convierte 'YYYY-MM-DD' a Date local (sin el desfase de zona horaria de new Date(iso)). */
export const fechaLocal = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};

@Injectable({ providedIn: 'root' })
export class EventosService {
  private url = `${API_BASE}/eventos`;

  constructor(private http: HttpClient) {}

  /** Próximos eventos publicados (o los de un mes 'YYYY-MM'). */
  listar(opciones: { tipo?: TipoEvento; mes?: string; limite?: number } = {}): Observable<Evento[]> {
    let params = new HttpParams();
    if (opciones.tipo) params = params.set('tipo', opciones.tipo);
    if (opciones.mes) params = params.set('mes', opciones.mes);
    if (opciones.limite) params = params.set('limite', opciones.limite);
    return this.http.get<Evento[]>(this.url, { params });
  }

  inscribir(eventoId: number, datos: { nombre: string; correo: string }) {
    return this.http.post<{ mensaje: string }>(`${this.url}/${eventoId}/inscripciones`, datos);
  }

  inscribirClub(datos: { nombre: string; correo: string }) {
    return this.http.post<{ mensaje: string }>(`${API_BASE}/club-lectura/inscribir`, datos);
  }

  // ── Administración ──
  listarAdmin(): Observable<Evento[]> {
    return this.http.get<Evento[]>(`${this.url}/admin`);
  }

  crear(evento: EventoFormulario) {
    return this.http.post<{ mensaje: string; id: number }>(this.url, evento);
  }

  actualizar(id: number, evento: EventoFormulario) {
    return this.http.put<{ mensaje: string }>(`${this.url}/${id}`, evento);
  }

  eliminar(id: number) {
    return this.http.delete<{ mensaje: string }>(`${this.url}/${id}`);
  }

  inscripciones(id: number): Observable<Inscripcion[]> {
    return this.http.get<Inscripcion[]>(`${this.url}/${id}/inscripciones`);
  }
}
