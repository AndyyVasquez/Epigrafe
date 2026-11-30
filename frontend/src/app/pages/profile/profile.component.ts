import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { API_BASE } from '../../auth.service';
import { MiRelojComponent } from '../../components/mi-reloj/mi-reloj';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, MiRelojComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class Profile implements OnInit {
  passwordActual = '';
  nuevoPassword = '';
  guardando = signal(false);

  constructor(private http: HttpClient, private toast: ToastService, private route: ActivatedRoute) {}

  // /profile#reloj (enlace "Vincular mi reloj" del menú) baja directo a esa sección.
  // Se escucha el fragmento (no solo al cargar) para que funcione aunque ya estés en /profile.
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.route.fragment.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((f) => {
      if (f === 'reloj') {
        setTimeout(() => document.getElementById('reloj')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    });
  }

  cambiarPassword() {
    if (!localStorage.getItem('token')) {
      this.toast.info('No hay sesión activa.');
      return;
    }
    if (!this.passwordActual || !this.nuevoPassword) {
      this.toast.error('Escribe tu contraseña actual y la nueva.');
      return;
    }

    // La cuenta se toma del token en el servidor; no hace falta enviar el correo.
    this.guardando.set(true);
    this.http.put(`${API_BASE}/usuarios/cambiar-password`, {
      passwordActual: this.passwordActual,
      nuevoPassword: this.nuevoPassword
    }).subscribe({
      next: () => {
        this.toast.exito('¡Contraseña actualizada correctamente!');
        this.passwordActual = '';
        this.nuevoPassword = '';
        this.guardando.set(false); // el cambio de la señal también refresca los campos vaciados
      },
      error: (err) => {
        this.toast.error(err?.error?.error || 'No se pudo actualizar la contraseña.');
        this.guardando.set(false);
      }
    });
  }
}
