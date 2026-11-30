import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../auth.service';

/**
 * Encabezado común de las páginas de administración: título, descripción
 * y pestañas para moverse entre Resumen, Eventos y Catálogo.
 */
@Component({
  selector: 'app-admin-navbar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './admin-navbar.html'
})
export class AdminNavbarComponent {
  @Input() titulo = 'Administración';
  @Input() descripcion = '';

  constructor(public authService: AuthService) {}
}
