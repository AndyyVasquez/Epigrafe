import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';
import { Carrito } from '../../services/carrito.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css'],
})
export class Navbar {
  menuOpen = false;

  constructor(
    public authService: AuthService,
    public carrito: Carrito,
    private router: Router,
    private toast: ToastService
  ) {}

  toggleMenu() {
    this.menuOpen = !this.menuOpen;
  }

  closeMenu() {
    this.menuOpen = false;
  }

  async cerrarSesion() {
    await this.authService.cerrarSesion(); // V6: revoca el token en el servidor
    this.toast.info('Cerraste sesión correctamente.');
    this.closeMenu();
    this.router.navigate(['/']); // Redirige al inicio
  }
}
