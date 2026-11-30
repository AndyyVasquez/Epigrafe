import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';
import { Membresia, MembresiaService } from '../../services/membresia.service';

type Vista = 'cargando' | 'sin-sesion' | 'unirse' | 'miembro' | 'error';

/**
 * Programa de beneficios "Epígrafes" (gratuito).
 *  - Sin sesión: crear cuenta o iniciar sesión (y volver aquí).
 *  - Con sesión y sin membresía: aceptar términos y unirse.
 *  - Miembro: ID digital con folio para presentar en caja y estado de los beneficios.
 */
@Component({
  selector: 'app-beneficios',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './beneficios.component.html',
  styleUrl: './beneficios.component.css',
})
export class Beneficios implements OnInit {
  vista = signal<Vista>('cargando');
  membresia = signal<Membresia | null>(null);
  uniendo = signal(false);
  aceptaTerminos = false;
  nombreUsuario = '';

  constructor(private srv: MembresiaService, private auth: AuthService, private toast: ToastService) {}

  ngOnInit() {
    this.auth.user$.subscribe((u) => {
      this.nombreUsuario = u?.nombre || '';
      this.cargar();
    });
  }

  cargar() {
    if (!localStorage.getItem('token')) {
      this.membresia.set(null);
      this.vista.set('sin-sesion');
      return;
    }
    this.vista.set('cargando');
    this.srv.miMembresia().subscribe({
      next: (r) => {
        this.membresia.set(r.membresia ?? null);
        this.vista.set(r.miembro ? 'miembro' : 'unirse');
      },
      error: (err) => this.vista.set(err?.status === 401 ? 'sin-sesion' : 'error'),
    });
  }

  unirse() {
    if (!this.aceptaTerminos) {
      this.toast.error('Acepta los términos del programa para continuar.');
      return;
    }
    this.uniendo.set(true);
    this.srv.unirse().subscribe({
      next: (r) => {
        this.membresia.set(r.membresia ?? null);
        this.vista.set('miembro');
        this.uniendo.set(false);
        this.toast.exito(r.mensaje || '¡Bienvenido a Epígrafes!');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      error: (err) => {
        this.uniendo.set(false);
        this.toast.error(err?.error?.error || 'No se pudo completar tu registro al programa.');
      },
    });
  }

  async copiarFolio() {
    const folio = this.membresia()?.folio;
    if (!folio) return;
    try {
      await navigator.clipboard.writeText(folio);
      this.toast.info('Folio copiado.');
    } catch {
      this.toast.info(`Tu folio es ${folio}`);
    }
  }
}
