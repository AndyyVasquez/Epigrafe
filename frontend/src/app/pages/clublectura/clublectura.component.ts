import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Evento, EventosService, fechaLocal } from '../../services/eventos.service';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-clublectura',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './clublectura.component.html',
  styleUrl: './clublectura.component.css',
})
export class Clublectura implements OnInit {
  sesiones = signal<Evento[]>([]);
  cargando = signal(true);
  enviando = signal(false);
  inscrito = signal(false);
  nombre = '';
  correo = '';

  constructor(private eventos: EventosService, private auth: AuthService, private toast: ToastService) {}

  ngOnInit() {
    this.eventos.listar({ tipo: 'club_lectura', limite: 4 }).subscribe({
      next: (l) => {
        this.sesiones.set(l || []);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
    this.auth.user$.subscribe((u) => {
      if (u) {
        this.nombre = `${u.nombre} ${u.apellidos || ''}`.trim();
        this.correo = u.correo || '';
      }
    });
  }

  fecha(e: Evento) {
    const f = fechaLocal(e.fecha).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${f.charAt(0).toUpperCase()}${f.slice(1)} · ${e.hora_inicio} h`;
  }

  inscribir() {
    if (!this.nombre.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.correo.trim())) {
      this.toast.error('Escribe tu nombre y un correo válido.');
      return;
    }
    this.enviando.set(true);
    this.eventos.inscribirClub({ nombre: this.nombre.trim(), correo: this.correo.trim() }).subscribe({
      next: (res) => {
        this.toast.exito(res.mensaje);
        this.inscrito.set(true);
        this.enviando.set(false);
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudo completar la inscripción.');
        this.enviando.set(false);
      },
    });
  }
}
