import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ToastService } from '../../services/toast.service';
import { API_BASE } from '../../auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class Profile {
  passwordActual = '';
  nuevoPassword = '';
  guardando = signal(false);

  constructor(private http: HttpClient, private toast: ToastService) {}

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
