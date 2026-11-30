import { Injectable, signal } from '@angular/core';

export type ToastTipo = 'exito' | 'error' | 'info' | 'confirmar';

export interface Toast {
  id: number;
  mensaje: string;
  tipo: ToastTipo;
  /** Solo en los de tipo 'confirmar'. */
  textoConfirmar?: string;
  peligro?: boolean;
}

let siguienteId = 1;

@Injectable({ providedIn: 'root' })
export class ToastService {
  // Signal con la lista de toasts activos. El ToastContainer solo necesita
  // leer este signal para re-renderizarse automáticamente (aun en modo
  // zoneless), sin que ningún componente tenga que llamar nada manualmente.
  toasts = signal<Toast[]>([]);

  // Promesas pendientes de los toasts de confirmación, por id.
  private respuestas = new Map<number, (ok: boolean) => void>();

  private mostrar(mensaje: string, tipo: ToastTipo, duracionMs = 4000) {
    const id = siguienteId++;
    this.toasts.update((lista) => [...lista, { id, mensaje, tipo }]);

    setTimeout(() => this.cerrar(id), duracionMs);
  }

  exito(mensaje: string) {
    this.mostrar(mensaje, 'exito');
  }

  error(mensaje: string) {
    this.mostrar(mensaje, 'error');
  }

  info(mensaje: string) {
    this.mostrar(mensaje, 'info');
  }

  /**
   * Reemplazo de window.confirm(): muestra un toast con botones Confirmar / Cancelar
   * y resuelve true o false. Si nadie responde en 15 s se toma como "Cancelar".
   */
  confirmar(mensaje: string, opciones: { textoConfirmar?: string; peligro?: boolean } = {}): Promise<boolean> {
    const id = siguienteId++;
    this.toasts.update((lista) => [
      ...lista,
      { id, mensaje, tipo: 'confirmar', textoConfirmar: opciones.textoConfirmar ?? 'Confirmar', peligro: opciones.peligro ?? true },
    ]);
    setTimeout(() => this.responder(id, false), 15000);
    return new Promise<boolean>((resolve) => this.respuestas.set(id, resolve));
  }

  responder(id: number, ok: boolean) {
    const resolver = this.respuestas.get(id);
    this.respuestas.delete(id);
    this.toasts.update((lista) => lista.filter((t) => t.id !== id));
    resolver?.(ok);
  }

  cerrar(id: number) {
    // Cerrar un toast de confirmación con la ✕ equivale a "Cancelar".
    if (this.respuestas.has(id)) return this.responder(id, false);
    this.toasts.update((lista) => lista.filter((t) => t.id !== id));
  }
}
