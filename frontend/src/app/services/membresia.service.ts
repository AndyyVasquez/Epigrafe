import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE } from '../auth.service';

export interface Membresia {
  folio: string;
  nivel: string;
  creada_en: string;
  bienvenida_canjeada_en: string | null;
  nombre: string;
  apellidos: string | null;
}

export interface MembresiaVerificada extends Membresia {
  habilitado: boolean;
  canjeada_por_nombre: string | null;
}

export interface EstadoMembresia {
  miembro: boolean;
  membresia?: Membresia;
  mensaje?: string;
}

@Injectable({ providedIn: 'root' })
export class MembresiaService {
  private url = `${API_BASE}/membresia`;

  constructor(private http: HttpClient) {}

  miMembresia(): Observable<EstadoMembresia> {
    return this.http.get<EstadoMembresia>(this.url);
  }

  unirse(): Observable<EstadoMembresia> {
    return this.http.post<EstadoMembresia>(this.url, { acepta_terminos: true });
  }

  // ── Personal ──
  verificar(folio: string): Observable<MembresiaVerificada> {
    return this.http.get<MembresiaVerificada>(`${this.url}/verificar/${encodeURIComponent(folio)}`);
  }

  canjearBienvenida(folio: string) {
    return this.http.post<{ mensaje: string; bienvenida_canjeada_en: string }>(
      `${this.url}/${encodeURIComponent(folio)}/canjear-bienvenida`, {}
    );
  }

  resumen() {
    return this.http.get<{ total: number; nuevos_mes: number; bienvenidas_canjeadas: number }>(`${this.url}/admin/resumen`);
  }
}
