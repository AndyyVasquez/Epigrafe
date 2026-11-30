import { Component, isDevMode } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Navbar } from './components/navbar/navbar.component';
import { Footer } from './components/footer/footer.component';
import { ToastContainer } from './services/toast/toast.component';
import { BannerSeguimientoComponent } from './components/banner-seguimiento/banner-seguimiento';
import { EstadoAppComponent } from './components/estado-app/estado-app';
import { API_BASE } from './auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, Navbar, Footer, ToastContainer, BannerSeguimientoComponent, EstadoAppComponent],
  templateUrl: './app.component.html'
})
export class AppComponent {
  constructor() {
    // El servidor (Render, plan gratuito) se duerme sin tráfico y tarda ~30-50 s en despertar.
    // Se le "toca" en cuanto abre la web, así ya está despierto cuando la persona pide o paga.
    // Solo en producción: en desarrollo y en las pruebas no se sale a la red.
    if (!isDevMode() && typeof fetch === 'function') {
      fetch(`${API_BASE}/salud`, { cache: 'no-store' }).catch(() => undefined);
    }
  }
}
