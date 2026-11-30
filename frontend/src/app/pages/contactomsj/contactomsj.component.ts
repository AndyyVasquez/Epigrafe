import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

// Estados posibles del formulario. El DOM se actualiza en función de este
// estado (ver contactomsj.component.html), nunca lo tocamos a mano.
type EstadoEnvio = 'inactivo' | 'enviando' | 'exito' | 'error';

@Component({
  selector: 'app-contacto-mensaje',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './contactomsj.component.html',
  styleUrl: './contactomsj.component.css',
})
export class Contactomsj {
  // Modelo del formulario, enlazado con [(ngModel)] en el HTML
  form = { nombre: '', correo: '', asunto: '', mensaje: '' };

  // Signals: la app corre sin zone.js, así que los cambios hechos después de un
  // `await` solo se reflejan en pantalla si el estado vive en una señal.
  estado = signal<EstadoEnvio>('inactivo');
  mensajeError = signal('');
  intentoEnviar = signal(false);

  constructor(private http: HttpClient, private toast: ToastService) {}

  // Comunicación asíncrona con el backend usando async/await.
  // Mientras la petición está en curso, estado = 'enviando' muestra un spinner
  // y deshabilita el botón (evita doble envío).
  async enviarMensaje(formulario: NgForm) {
    this.intentoEnviar.set(true);
    if (formulario.invalid) {
      formulario.form.markAllAsTouched();
      this.toast.error('Revisa los campos marcados antes de enviar.');
      return;
    }

    this.estado.set('enviando');
    this.mensajeError.set('');

    try {
      await firstValueFrom(
        this.http.post<{ mensaje: string; id: number }>(`${API_BASE}/contacto`, {
          nombre: this.form.nombre.trim(),
          correo: this.form.correo.trim(),
          asunto: this.form.asunto.trim(),
          mensaje: this.form.mensaje.trim(),
        })
      );

      this.estado.set('exito');
      this.toast.exito('¡Mensaje enviado! Te responderemos pronto.');
      this.form = { nombre: '', correo: '', asunto: '', mensaje: '' };
      this.intentoEnviar.set(false);
    } catch (err: any) {
      this.estado.set('error');
      this.mensajeError.set(
        err?.status === 429
          ? 'Has enviado varios mensajes seguidos. Intenta de nuevo en unos minutos.'
          : err?.status === 0
            ? 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.'
            : err?.error?.errores?.[0]?.msg ||
              err?.error?.error ||
              'No se pudo enviar el mensaje. Intenta de nuevo en unos minutos.'
      );
    }
  }

  reintentar() {
    this.estado.set('inactivo');
    this.mensajeError.set('');
  }
}
