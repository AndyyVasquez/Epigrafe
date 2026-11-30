import { Component, OnInit, OnDestroy, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Evento, EventosService, fechaLocal } from '../../services/eventos.service';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

interface Tema {
  etiqueta: string;
  tarjeta: string;   // clases de la tarjeta
  insignia: string;  // clases de la insignia superior
}

@Component({
  selector: 'app-highlights',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './highlights.component.html',
  styleUrl: './highlights.component.css',
})
export class Highlights implements OnInit, OnDestroy {
  libros = [
    {
      titulo: 'El trato: Fuera del campus',
      autor: 'Elle Kennedy',
      recomendacion: 'Una selección especial para disfrutar de un romance y un buen café.',
      imagen: 'img/thedeal.png',
    },
    {
      titulo: 'Orgullo y Prejuicio',
      autor: 'Jane Austen',
      recomendacion: 'Un clásico indispensable. Acompáñalo con nuestro Latte de Vainilla.',
      imagen: 'img/orgulloprejuicio.png',
    },
    {
      titulo: 'Una Corte de Niebla y Furia',
      autor: 'Sarah J. Maas',
      recomendacion: 'Adéntrate a la fantasía con el 2do libro de la saga de ACOTAR',
      imagen: 'img/acotar.png',
    },
  ];

  // Signals: el sitio corre sin zone.js, así que el carrusel necesita señales para refrescarse.
  indiceActual = signal(0);
  private intervalo: ReturnType<typeof setInterval> | null = null;

  // Club de lectura (próxima sesión desde la BD)
  sesion = signal<Evento | null>(null);
  cargandoSesion = signal(true);
  mostrarFormulario = signal(false);
  enviando = signal(false);
  inscrito = signal(false);
  nombreUsuario = '';
  emailUsuario = '';

  /** Estilo de la tarjeta según el mes de la sesión (o el actual si no hay sesión). */
  tema = computed<Tema>(() => {
    const s = this.sesion();
    const mes = s ? fechaLocal(s.fecha).getMonth() : new Date().getMonth();
    switch (mes) {
      case 11: return { etiqueta: '🎄 Edición navideña', tarjeta: 'bg-verde-epigrafe text-crema-fondo border-verde-epigrafe', insignia: 'bg-crema-fondo text-verde-epigrafe' };
      case 10: return { etiqueta: '🕯️ Mes de Día de Muertos', tarjeta: 'bg-orange-50 border-orange-200', insignia: 'bg-orange-600 text-white' };
      case 0: case 1: return { etiqueta: '📚 Nuevos propósitos lectores', tarjeta: 'bg-white border-gray-100', insignia: 'bg-verde-epigrafe text-crema-fondo' };
      case 2: case 3: case 4: return { etiqueta: '🌸 Edición de primavera', tarjeta: 'bg-rose-50 border-rose-100', insignia: 'bg-rose-500 text-white' };
      case 5: case 6: case 7: return { etiqueta: '☀️ Edición de verano', tarjeta: 'bg-amber-50 border-amber-200', insignia: 'bg-amber-600 text-white' };
      default: return { etiqueta: '🍂 Edición de otoño', tarjeta: 'bg-amber-50/70 border-amber-100', insignia: 'bg-verde-epigrafe text-crema-fondo' };
    }
  });

  oscuro = computed(() => this.tema().tarjeta.includes('bg-verde-epigrafe'));

  fechaTexto = computed(() => {
    const s = this.sesion();
    if (!s) return '';
    const f = fechaLocal(s.fecha).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${f.charAt(0).toUpperCase()}${f.slice(1)} · ${s.hora_inicio} h`;
  });

  cuentaRegresiva = computed(() => {
    const s = this.sesion();
    if (!s) return '';
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const dias = Math.round((fechaLocal(s.fecha).getTime() - hoy.getTime()) / 86400000);
    if (dias <= 0) return '¡Es hoy!';
    if (dias === 1) return '¡Es mañana!';
    return `Faltan ${dias} días`;
  });

  lugares = computed(() => {
    const s = this.sesion();
    return s && s.cupo !== null ? Math.max(0, s.cupo - s.inscritos) : null;
  });

  constructor(private eventos: EventosService, private auth: AuthService, private toast: ToastService) {}

  ngOnInit() {
    this.iniciarCarrusel();
    this.eventos.listar({ tipo: 'club_lectura', limite: 1 }).subscribe({
      next: (lista) => {
        this.sesion.set(lista?.[0] ?? null);
        this.cargandoSesion.set(false);
      },
      error: () => this.cargandoSesion.set(false),
    });
    this.auth.user$.subscribe((u) => {
      if (u) {
        this.nombreUsuario = `${u.nombre} ${u.apellidos || ''}`.trim();
        this.emailUsuario = u.correo || '';
      }
    });
  }

  ngOnDestroy() {
    this.detenerCarrusel();
  }

  iniciarCarrusel() {
    this.intervalo = setInterval(() => this.siguienteLibro(), 5000);
  }
  detenerCarrusel() {
    if (this.intervalo) clearInterval(this.intervalo);
  }
  siguienteLibro() {
    this.indiceActual.update((i) => (i + 1) % this.libros.length);
  }
  seleccionarLibro(indice: number) {
    this.indiceActual.set(indice);
    this.detenerCarrusel();
    this.iniciarCarrusel();
  }

  cancelarFormulario() {
    this.mostrarFormulario.set(false);
  }

  enviarFormulario() {
    const s = this.sesion();
    if (!s) return;
    if (!this.nombreUsuario.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.emailUsuario.trim())) {
      this.toast.error('Escribe tu nombre y un correo válido.');
      return;
    }
    this.enviando.set(true);
    this.eventos.inscribir(s.id, { nombre: this.nombreUsuario.trim(), correo: this.emailUsuario.trim() }).subscribe({
      next: (res) => {
        this.toast.exito(res.mensaje);
        this.inscrito.set(true);
        this.mostrarFormulario.set(false);
        this.enviando.set(false);
        this.sesion.update((x) => (x ? { ...x, inscritos: x.inscritos + 1 } : x));
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudo completar la inscripción.');
        this.enviando.set(false);
      },
    });
  }
}
