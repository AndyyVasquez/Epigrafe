import { ChangeDetectorRef, Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminNavbarComponent } from '../admin-navbar/admin-navbar';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../auth.service';
import {
  Evento, EventoFormulario, EventosService, Inscripcion, TIPOS_EVENTO, etiquetaTipo, fechaLocal
} from '../../services/eventos.service';

const MAX_IMAGEN_BYTES = 3 * 1024 * 1024;

@Component({
  selector: 'app-admin-eventos',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminNavbarComponent],
  templateUrl: './admin-eventos.html'
})
export class AdminEventosComponent implements OnInit {
  eventos = signal<Evento[]>([]);
  cargando = signal(true);
  guardando = signal(false);
  filtro = signal<'proximos' | 'pasados' | 'todos'>('proximos');

  formAbierto = signal(false);
  editandoId = signal<number | null>(null);
  form: EventoFormulario = this.formVacio();

  // Inscripciones del evento seleccionado
  verInscritosDe = signal<Evento | null>(null);
  inscripciones = signal<Inscripcion[]>([]);
  cargandoInscritos = signal(false);

  esAdmin = false;
  readonly tipos = TIPOS_EVENTO;
  readonly etiquetaTipo = etiquetaTipo;

  private hoyIso = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local

  eventosVisibles = computed(() => {
    const f = this.filtro();
    const lista = this.eventos();
    if (f === 'todos') return lista;
    if (f === 'pasados') return lista.filter((e) => e.fecha < this.hoyIso);
    return lista.filter((e) => e.fecha >= this.hoyIso).sort((a, b) => (a.fecha + a.hora_inicio).localeCompare(b.fecha + b.hora_inicio));
  });

  totalProximos = computed(() => this.eventos().filter((e) => e.fecha >= this.hoyIso && e.publicado).length);
  totalInscritos = computed(() => this.eventos().filter((e) => e.fecha >= this.hoyIso).reduce((a, e) => a + e.inscritos, 0));
  borradores = computed(() => this.eventos().filter((e) => !e.publicado).length);

  constructor(private srv: EventosService, private toast: ToastService, private cdr: ChangeDetectorRef, auth: AuthService) {
    auth.user$.subscribe((u) => (this.esAdmin = u?.rol === 'Administrador'));
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.cargando.set(true);
    this.srv.listarAdmin().subscribe({
      next: (data) => {
        this.eventos.set(data || []);
        this.cargando.set(false);
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudieron cargar los eventos.');
        this.cargando.set(false);
      }
    });
  }

  private formVacio(): EventoFormulario {
    return {
      titulo: '', descripcion: '', tipo: 'club_lectura', fecha: '', hora_inicio: '18:00', hora_fin: '20:00',
      lugar: 'Epígrafe Cafebrería', libro: '', autor_libro: '', cupo: 20, precio: 0, imagen: '', publicado: true,
    };
  }

  nuevo() {
    this.editandoId.set(null);
    this.form = this.formVacio();
    this.formAbierto.set(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  editar(e: Evento) {
    this.editandoId.set(e.id);
    const { id, inscritos, ...resto } = e;
    this.form = { ...resto, hora_fin: e.hora_fin || '', libro: e.libro || '', autor_libro: e.autor_libro || '', imagen: e.imagen || '' };
    this.formAbierto.set(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  duplicar(e: Evento) {
    this.editar(e);
    this.editandoId.set(null);
    this.form.fecha = '';
    this.form.titulo = `${e.titulo} (copia)`;
  }

  cerrarFormulario() {
    this.formAbierto.set(false);
    this.editandoId.set(null);
  }

  onImagen(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.toast.error('Selecciona un archivo de imagen.');
      return;
    }
    if (file.size > MAX_IMAGEN_BYTES) {
      this.toast.error('La imagen pesa más de 3 MB. Usa una más ligera.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.form.imagen = reader.result as string;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  guardar() {
    const f = this.form;
    if (!f.titulo.trim() || !f.fecha || !f.hora_inicio) {
      this.toast.error('Título, fecha y hora de inicio son obligatorios.');
      return;
    }
    if (f.hora_fin && f.hora_fin <= f.hora_inicio) {
      this.toast.error('La hora de fin debe ser posterior a la de inicio.');
      return;
    }
    const datos: EventoFormulario = {
      ...f,
      cupo: f.cupo ? Number(f.cupo) : null,
      precio: Number(f.precio) || 0,
      hora_fin: f.hora_fin || null,
      libro: f.libro || null,
      autor_libro: f.autor_libro || null,
      imagen: f.imagen || null,
    };
    this.guardando.set(true);
    const id = this.editandoId();
    const peticion = id ? this.srv.actualizar(id, datos) : this.srv.crear(datos);
    peticion.subscribe({
      next: (res) => {
        this.toast.exito(res.mensaje);
        this.guardando.set(false);
        this.cerrarFormulario();
        this.cargar();
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudo guardar el evento.');
        this.guardando.set(false);
      }
    });
  }

  alternarPublicado(e: Evento) {
    const { id, inscritos, ...datos } = e;
    this.srv.actualizar(id, { ...datos, publicado: !e.publicado }).subscribe({
      next: () => {
        this.eventos.update((l) => l.map((x) => (x.id === id ? { ...x, publicado: !e.publicado } : x)));
        this.toast.exito(e.publicado ? 'Evento ocultado del sitio.' : 'Evento publicado.');
      },
      error: (err) => this.toast.error(err?.error?.error || 'No se pudo actualizar el evento.')
    });
  }

  async eliminar(e: Evento) {
    const aviso = e.inscritos > 0 ? ` Tiene ${e.inscritos} persona(s) inscrita(s).` : '';
    const ok = await this.toast.confirmar(`¿Eliminar "${e.titulo}"?${aviso} Esta acción no se puede deshacer.`, {
      textoConfirmar: 'Eliminar',
    });
    if (!ok) return;
    this.srv.eliminar(e.id).subscribe({
      next: () => {
        this.eventos.update((l) => l.filter((x) => x.id !== e.id));
        this.toast.info('Evento eliminado.');
      },
      error: (err) => this.toast.error(err?.error?.error || 'No se pudo eliminar el evento.')
    });
  }

  abrirInscritos(e: Evento) {
    this.verInscritosDe.set(e);
    this.inscripciones.set([]);
    this.cargandoInscritos.set(true);
    this.srv.inscripciones(e.id).subscribe({
      next: (data) => {
        this.inscripciones.set(data);
        this.cargandoInscritos.set(false);
      },
      error: () => {
        this.toast.error('No se pudieron cargar las inscripciones.');
        this.cargandoInscritos.set(false);
      }
    });
  }

  exportarInscritos() {
    const e = this.verInscritosDe();
    if (!e) return;
    const escapar = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const filas = [['Nombre', 'Correo', 'Fecha de inscripción'], ...this.inscripciones().map((i) => [i.nombre, i.correo, new Date(i.creado_en).toLocaleString('es-MX')])];
    const csv = '﻿' + filas.map((f) => f.map(escapar).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `inscritos-${e.fecha}-${e.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  fechaLarga(e: Evento) {
    return fechaLocal(e.fecha).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  ocupacion(e: Evento): number {
    return e.cupo ? Math.min(100, Math.round((e.inscritos / e.cupo) * 100)) : 0;
  }
}
