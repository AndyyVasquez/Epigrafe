import { Routes } from '@angular/router';
import { Home } from './pages/home/home.component';
import { MenuBebidas } from './pages/menu-bebidas/menu-bebidas.component';
import { MenuPostres } from './pages/menu-postres/menu-postres.component';
import { MenuPromociones } from './pages/menu-promociones/menu-promociones.component';
import {Libreria} from './pages/libreria/libreria.component';
import { Clublectura } from './pages/clublectura/clublectura.component';
import { Eventos } from './pages/eventos/eventos.component';
import { IniciarSesion } from './pages/iniciar-sesion/iniciar-sesion.component';
import { authGuard } from './auth-guard';
import { ResumenPickup } from './pages/resumenpickup/resumenpickup.component';
import { SeguimientoPedidoComponent } from './pages/seguimiento-pedido/seguimiento-pedido';


export const routes: Routes = [
  { path: '', component: Home }, // La ruta raíz (Inicio)
  { path: 'menu/bebidas', component: MenuBebidas },
  { path: 'menu/postres', component: MenuPostres },
  { path: 'menu/promociones', component: MenuPromociones },
  { path: 'libreria/novedades', component: Libreria },
  { path: 'libreria/clasicos', loadComponent: () => import('./pages/clasicos/clasicos.component').then((m) => m.Clasicos) },
  { path: 'libreria/ediciones-merch', loadComponent: () => import('./pages/ediciones-merch/ediciones-merch.component').then((m) => m.EdicionesMerch) },
  { path: 'libreria/catalogo', loadComponent: () => import('./pages/catalogo/catalogo.component').then((m) => m.Catalogo) },
  { path: 'pickup/resumen', component: ResumenPickup },
  { path: 'clublectura', component: Clublectura },
  { path: 'eventos', component: Eventos },
  { path: 'beneficios', loadComponent: () => import('./pages/beneficios/beneficios.component').then((m) => m.Beneficios) },
  { path: 'mi-pedido', component: SeguimientoPedidoComponent },
  // Destino del QR que muestra el reloj Wear OS (la página pide login si hace falta)
  { path: 'vincular-reloj', loadComponent: () => import('./pages/vincular-reloj/vincular-reloj').then((m) => m.VincularRelojComponent) },
  { path: 'contacto/ubicacion', loadComponent: () => import('./pages/ubicacion/ubicacion.component').then((m) => m.Ubicacion) },
  { path: 'contacto/faq', loadComponent: () => import('./pages/faq/faq.component').then((m) => m.Faq) },
  { path: 'contacto/facturacion', loadComponent: () => import('./pages/facturacion/facturacion.component').then((m) => m.Facturacion) },
  { path: 'contacto/mensaje', loadComponent: () => import('./pages/contactomsj/contactomsj.component').then((m) => m.Contactomsj) },
  { path: 'terminos/terminos', loadComponent: () => import('./pages/terminos/terminos.component').then((m) => m.Terminos) },
  { path: 'profile', loadComponent: () => import('./pages/profile/profile.component').then((m) => m.Profile), canActivate: [authGuard] },
  // Vincular / administrar el reloj Wear OS de la cuenta (cualquier rol)
  { path: 'mi-reloj', loadComponent: () => import('./pages/mi-reloj/mi-reloj-page').then((m) => m.MiRelojPage), canActivate: [authGuard] },
  { path: 'login', component: IniciarSesion },
  { path: 'registro', loadComponent: () => import('./pages/registro/registro.component').then((m) => m.Registro) },
  {
    path: 'admin/dashboard',
    // Las páginas de administración se cargan bajo demanda: los clientes no descargan su código.
    loadComponent: () => import('./admin/dashboard/dashboard.component').then((m) => m.Dashboard),
    canActivate: [authGuard],
    data: { roles: ['Administrador'] }
  },
  {
    path: 'admin/eventos',
    loadComponent: () => import('./admin/admin-eventos/admin-eventos').then((m) => m.AdminEventosComponent),
    canActivate: [authGuard],
    data: { roles: ['Administrador', 'Editor'] }
  },
  {
    path: 'editor/catalogo',
    loadComponent: () => import('./admin/editorlibreria/editorlibreria.component').then((m) => m.EditorLibreria),
    canActivate: [authGuard],
    data: { roles: ['Administrador', 'Editor'] }
  },
  { path: '**', redirectTo: '' } // Si escriben una URL que no existe, los regresa al inicio
];
