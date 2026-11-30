import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastService } from '../../services/toast.service';


@Component({
  selector: 'app-registro',
  imports: [FormsModule],
  templateUrl: './registro.component.html',
  styleUrl: './registro.component.css',
})

export class Registro {
  usuario = { nombre: '', apellidos: '', correo: '', password: '', telefono: '', genero: '', gusto_literario: '' };
  enviando = signal(false);

  constructor(
    private http: HttpClient,
    private router: Router,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  /** Solo rutas internas (evita usar el registro como redirección abierta). */
  private destinoSeguro(): string | null {
    const d = this.route.snapshot.queryParamMap.get('returnUrl');
    return d && d.startsWith('/') && !d.startsWith('//') && !d.includes('\\') ? d : null;
  }

  registrarUsuario() {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.http.post('https://epigrafe.onrender.com/api/auth/registro', this.usuario)
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.toast.exito('Registro exitoso. Inicia sesión para continuar.');
          // Al login con el correo ya escrito y, si venía de otra página (p. ej. /beneficios), de regreso ahí.
          const queryParams: Record<string, string> = { correo: this.usuario.correo.trim() };
          const destino = this.destinoSeguro();
          if (destino) queryParams['returnUrl'] = destino;
          this.router.navigate(['/login'], { queryParams });
        },
        error: (err) => {
          this.enviando.set(false);
          this.toast.error(err.error?.error || 'Error al registrar');
        }
      });
  }
}
