import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { API_BASE } from '../../auth.service';
import { Carrito } from '../../services/carrito.service';
import { ToastService } from '../../services/toast.service';

type Periodo = 'mañana' | 'tarde' | 'noche';
type Temporada = 'invierno' | 'primavera' | 'verano' | 'otono' | 'muertos' | 'navidad';

interface Recomendacion {
  titulo: string;
  subtitulo: string;
  imagen: string;
  maridaje: { nombre: string; imagen: string };
  buscar: string[]; // palabras para encontrar la bebida en el catálogo
}

/**
 * Recomendaciones según la hora del día y la temporada del año.
 * Las imágenes son las del sitio (public/img); la bebida se busca en el catálogo
 * para mostrar su precio y poder agregarla directamente al pedido pickup.
 */
const RECOMENDACIONES: Record<Temporada, Record<Periodo, Recomendacion>> = {
  navidad: {
    mañana: { titulo: 'Latte de Canela y Piloncillo', subtitulo: 'El abrazo más dulce de diciembre para empezar a leer con calma.', imagen: 'img/latte.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['latte'] },
    tarde: { titulo: 'Chemex de Temporada', subtitulo: 'Un filtrado limpio con notas a cacao y frutos rojos, ideal entre capítulo y capítulo.', imagen: 'img/chemex.png', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['chemex', 'filtrado'] },
    noche: { titulo: 'Americano de Sobremesa', subtitulo: 'Suave y reconfortante para las noches frías de posadas y buenas historias.', imagen: 'img/americano.png', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['americano'] },
  },
  muertos: {
    mañana: { titulo: 'Latte de Especialidad', subtitulo: 'Para acompañar el pan de muerto y las lecturas que nos traen de vuelta a los que amamos.', imagen: 'img/latte.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['latte'] },
    tarde: { titulo: 'Espresso Doble', subtitulo: 'Intenso como una novela de Rulfo. Perfecto para las tardes de otoño.', imagen: 'img/expressdoble.jpg', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['espresso', 'expreso'] },
    noche: { titulo: 'Americano de Sobremesa', subtitulo: 'Una taza tranquila para cerrar el día junto a la ofrenda y un buen libro.', imagen: 'img/americano.png', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['americano'] },
  },
  invierno: {
    mañana: { titulo: 'Latte de Especialidad', subtitulo: 'El equilibrio perfecto para despertar y acompañar tu lectura matutina.', imagen: 'img/latte.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['latte'] },
    tarde: { titulo: 'Chemex de Origen', subtitulo: 'Método lento para tardes lentas. Notas dulces y cuerpo ligero.', imagen: 'img/chemex.png', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['chemex', 'filtrado'] },
    noche: { titulo: 'Americano Suave', subtitulo: 'Cálido y ligero para cerrar el día con una buena historia.', imagen: 'img/americano.png', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['americano'] },
  },
  primavera: {
    mañana: { titulo: 'Latte de Especialidad', subtitulo: 'Empieza la mañana con la suavidad de nuestra leche texturizada.', imagen: 'img/latte.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['latte'] },
    tarde: { titulo: 'Espresso Tonic', subtitulo: 'Burbujeante, cítrico y refrescante para las tardes de primavera.', imagen: 'img/tonicexpresso.jpg', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['tonic'] },
    noche: { titulo: 'Americano Suave', subtitulo: 'Ligero y aromático, para leer un capítulo más.', imagen: 'img/americano.png', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['americano'] },
  },
  verano: {
    mañana: { titulo: 'Cold Brew', subtitulo: 'Extracción en frío de 18 horas: energía suave para las mañanas de calor.', imagen: 'img/cold.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['cold'] },
    tarde: { titulo: 'Espresso Tonic', subtitulo: 'Refresca tu tarde y tu lectura con burbujas y espresso.', imagen: 'img/tonicexpresso.jpg', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['tonic'] },
    noche: { titulo: 'Cold Brew', subtitulo: 'Para las noches cálidas de lectura en la terraza.', imagen: 'img/cold.jpg', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['cold'] },
  },
  otono: {
    mañana: { titulo: 'Latte de Especialidad', subtitulo: 'El equilibrio perfecto para despertar y acompañar tu lectura matutina.', imagen: 'img/latte.jpg', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['latte'] },
    tarde: { titulo: 'Cold Brew', subtitulo: 'Refresca tu tarde y tu lectura con nuestro delicioso Cold Brew.', imagen: 'img/cold.jpg', maridaje: { nombre: 'Pan de higo y nuez', imagen: 'img/higonuez.jpg' }, buscar: ['cold'] },
    noche: { titulo: 'Americano de Sobremesa', subtitulo: 'Una taza tranquila para cerrar tu día con una buena historia.', imagen: 'img/americano.png', maridaje: { nombre: 'Croissant de mantequilla', imagen: 'img/croissant.jpg' }, buscar: ['americano'] },
  },
};

@Component({
  selector: 'app-starline',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './starline.component.html',
})
export class Starline implements OnInit, OnDestroy {
  periodo = signal<Periodo>('mañana');
  temporada = signal<Temporada>('otono');
  rec = signal<Recomendacion>(RECOMENDACIONES.otono.mañana);
  producto = signal<any | null>(null); // bebida encontrada en el catálogo
  visible = signal(false);

  private reloj: ReturnType<typeof setInterval> | null = null;

  constructor(private http: HttpClient, private carrito: Carrito, private toast: ToastService) {}

  ngOnInit() {
    this.configurar();
    // Si la persona deja la página abierta, el banner cambia solo al pasar de mañana a tarde/noche.
    this.reloj = setInterval(() => this.configurar(), 10 * 60 * 1000);
    setTimeout(() => this.visible.set(true), 150);
  }

  ngOnDestroy() {
    if (this.reloj) clearInterval(this.reloj);
  }

  get etiquetaTemporada(): string {
    return {
      navidad: '🎄 Especial de temporada navideña',
      muertos: '🕯️ Temporada de Día de Muertos',
      invierno: '❄️ Para los días fríos',
      primavera: '🌸 Especial de primavera',
      verano: '☀️ Especial de verano',
      otono: '🍂 Selección de otoño',
    }[this.temporada()];
  }

  get saludo(): string {
    return { mañana: 'Buenos días', tarde: 'Buenas tardes', noche: 'Buenas noches' }[this.periodo()];
  }

  private configurar() {
    const ahora = new Date();
    const hora = ahora.getHours();
    const mes = ahora.getMonth(); // 0 = enero
    const dia = ahora.getDate();

    const periodo: Periodo = hora >= 6 && hora < 12 ? 'mañana' : hora >= 12 && hora < 19 ? 'tarde' : 'noche';
    let temporada: Temporada;
    if (mes === 11 || (mes === 0 && dia <= 6)) temporada = 'navidad';
    else if ((mes === 9 && dia >= 20) || mes === 10) temporada = 'muertos';
    else if (mes <= 1) temporada = 'invierno';
    else if (mes <= 4) temporada = 'primavera';
    else if (mes <= 7) temporada = 'verano';
    else temporada = 'otono';

    const cambio = periodo !== this.periodo() || temporada !== this.temporada() || !this.producto();
    this.periodo.set(periodo);
    this.temporada.set(temporada);
    this.rec.set(RECOMENDACIONES[temporada][periodo]);
    if (cambio) this.buscarEnCatalogo();
  }

  private buscarEnCatalogo() {
    this.http.get<any[]>(`${API_BASE}/catalogo`, { params: { categoria: 'bebida' } }).subscribe({
      next: (bebidas) => {
        const claves = this.rec().buscar;
        const encontrada = (bebidas || []).find((b) => {
          const n = (b.titulo || b.nombre || '').toLowerCase();
          return claves.some((k) => n.includes(k)) && Number(b.stock) > 0;
        });
        this.producto.set(encontrada || null);
      },
      error: () => this.producto.set(null),
    });
  }

  agregar() {
    const p = this.producto();
    if (!p) return;
    this.carrito.agregarAlCarrito(p);
    this.toast.exito(`¡"${p.titulo || p.nombre}" agregado a tu pedido!`);
  }
}
