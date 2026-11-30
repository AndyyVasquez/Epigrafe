import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';
import { Evento, EventosService, TIPOS_EVENTO, TipoEvento, etiquetaTipo, fechaLocal } from '../../services/eventos.service';

@Component({
  selector: 'app-eventos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './eventos.component.html'
})
export class Eventos implements OnInit {
  eventos = signal<Evento[]>([]);
  cargando = signal(true);
  error = signal(false);
  filtroTipo = signal<TipoEvento | ''>('');

  // Inscripción
  eventoAbierto = signal<number | null>(null);
  enviando = signal(false);
  inscritos = signal<Set<number>>(new Set());
  nombre = '';
  correo = '';

  readonly tipos = TIPOS_EVENTO;
  readonly etiquetaTipo = etiquetaTipo;

  /** Eventos filtrados y agrupados por mes ("diciembre de 2026"). */
  grupos = computed(() => {
    const filtro = this.filtroTipo();
    const lista = this.eventos().filter((e) => !filtro || e.tipo === filtro);
    const mapa = new Map<string, Evento[]>();
    for (const e of lista) {
      const mes = fechaLocal(e.fecha).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
      mapa.set(mes, [...(mapa.get(mes) || []), e]);
    }
    return [...mapa.entries()].map(([mes, eventos]) => ({ mes, eventos }));
  });

  constructor(private eventosSrv: EventosService, private auth: AuthService, private toast: ToastService) {}

  ngOnInit() {
    this.cargar();
    this.auth.user$.subscribe((u) => {
      if (u) {
        this.nombre = `${u.nombre} ${u.apellidos || ''}`.trim();
        this.correo = u.correo || '';
      }
    });
  }

  cargar() {
    this.cargando.set(true);
    this.error.set(false);
    this.eventosSrv.listar().subscribe({
      next: (data) => {
        this.eventos.set(data || []);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      }
    });
  }

  dia(e: Evento) {
    return fechaLocal(e.fecha).getDate();
  }

  mesCorto(e: Evento) {
    return fechaLocal(e.fecha).toLocaleDateString('es-MX', { month: 'short' }).replace('.', '');
  }

  diaSemana(e: Evento) {
    return fechaLocal(e.fecha).toLocaleDateString('es-MX', { weekday: 'long' });
  }

  lugaresRestantes(e: Evento): number | null {
    return e.cupo === null ? null : Math.max(0, e.cupo - e.inscritos);
  }

  precio(e: Evento) {
    return Number(e.precio) > 0 ? `$${Number(e.precio).toFixed(0)} MXN` : 'Entrada libre';
  }

  alternarInscripcion(id: number) {
    this.eventoAbierto.set(this.eventoAbierto() === id ? null : id);
  }

  inscribir(e: Evento) {
    if (!this.nombre.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.correo.trim())) {
      this.toast.error('Escribe tu nombre y un correo válido.');
      return;
    }
    this.enviando.set(true);
    this.eventosSrv.inscribir(e.id, { nombre: this.nombre.trim(), correo: this.correo.trim() }).subscribe({
      next: (res) => {
        this.toast.exito(res.mensaje);
        this.inscritos.update((s) => new Set(s).add(e.id));
        this.eventos.update((lista) => lista.map((x) => (x.id === e.id ? { ...x, inscritos: x.inscritos + 1 } : x)));
        this.eventoAbierto.set(null);
        this.enviando.set(false);
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudo completar la inscripción.');
        this.enviando.set(false);
      }
    });
  }
}
