import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ToastService } from '../../services/toast.service';
import { API_BASE, AuthService } from '../../auth.service';
import { AdminNavbarComponent } from '../admin-navbar/admin-navbar';

const MAX_IMAGEN_BYTES = 3 * 1024 * 1024;

@Component({
  selector: 'app-editor-libreria',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminNavbarComponent],
  templateUrl: './editorlibreria.component.html',
  styleUrl: './editorlibreria.component.css'
})
export class EditorLibreria implements OnInit {
  productos: any[] = [];
  categoriaActiva: string = 'libro';
  busqueda: string = '';
  guardando = false;
  esAdmin = false;

  readonly categorias = [
    { id: 'libro', etiqueta: 'Libros' },
    { id: 'bebida', etiqueta: 'Bebidas' },
    { id: 'postre', etiqueta: 'Postres' },
    { id: 'promocion', etiqueta: 'Promociones' },
    { id: 'merch', etiqueta: 'Merch' },
  ];

  // Control de edición
  modoEdicion: boolean = false;
  productoEditandoId: number | null = null;

  nuevo = this.productoVacio('libro');

  private apiUrl = `${API_BASE}/catalogo`;

  constructor(
    private http: HttpClient,
    private toast: ToastService,
    private cdr: ChangeDetectorRef,
    auth: AuthService
  ) {
    auth.user$.subscribe((u) => (this.esAdmin = u?.rol === 'Administrador'));
  }

  ngOnInit() {
    this.cargarCatalogo();
  }

  get etiquetaCategoria(): string {
    const e = this.categorias.find((c) => c.id === this.categoriaActiva)?.etiqueta || 'Producto';
    return e.replace(/s$/, '').replace(/ione$/, 'ión');
  }

  private productoVacio(categoria: string) {
    return { categoria, titulo: '', autor: '', descripcion: '', precio: 0, stock: 0, imagen: '', tipo_etiqueta: 'General' };
  }

  cargarCatalogo() {
    this.http.get<any[]>(this.apiUrl).subscribe({
      next: (data) => {
        this.productos = data || [];
        this.cdr.markForCheck();
      },
      error: () => {
        this.productos = [];
        this.toast.error('Error al cargar el inventario.');
        this.cdr.markForCheck();
      }
    });
  }

  cambiarPestana(cat: string) {
    this.categoriaActiva = cat;
    this.cancelarEdicion();
  }

  get productosFiltrados() {
    const catActiva = this.categoriaActiva.trim().toLowerCase();
    const q = this.busqueda.trim().toLowerCase();
    return this.productos.filter((p) => {
      if ((p.categoria || '').trim().toLowerCase() !== catActiva) return false;
      return !q || (p.titulo || p.nombre || '').toLowerCase().includes(q);
    });
  }

  onFileSelected(event: any) {
    const file: File | undefined = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.toast.error('Selecciona un archivo de imagen.');
      return;
    }
    if (file.size > MAX_IMAGEN_BYTES) {
      this.toast.error('La imagen pesa más de 3 MB. Usa una más ligera.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.nuevo.imagen = reader.result as string;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  guardarProducto() {
    if (!this.nuevo.titulo.trim()) {
      this.toast.error('Escribe el nombre del producto.');
      return;
    }
    if (!(Number(this.nuevo.precio) >= 0) || !Number.isInteger(Number(this.nuevo.stock)) || Number(this.nuevo.stock) < 0) {
      this.toast.error('Revisa el precio y el stock (números mayores o iguales a 0).');
      return;
    }
    const datos = { ...this.nuevo, precio: Number(this.nuevo.precio), stock: Number(this.nuevo.stock) };
    const peticion = this.modoEdicion && this.productoEditandoId !== null
      ? this.http.put(`${this.apiUrl}/${this.productoEditandoId}`, datos)
      : this.http.post(this.apiUrl, datos);

    this.guardando = true;
    peticion.subscribe({
      next: () => {
        this.toast.exito(this.modoEdicion ? 'Producto actualizado.' : 'Producto agregado al catálogo.');
        this.guardando = false;
        this.cancelarEdicion();
        this.cargarCatalogo();
      },
      error: (err) => {
        this.guardando = false;
        this.toast.error(err?.error?.error || 'No se pudo guardar el producto.');
        this.cdr.markForCheck();
      }
    });
  }

  cargarParaEditar(item: any) {
    this.modoEdicion = true;
    this.productoEditandoId = item.id;
    this.nuevo = {
      categoria: item.categoria,
      titulo: item.titulo || item.nombre || '',
      autor: item.autor || '',
      descripcion: item.descripcion || '',
      precio: Number(item.precio) || 0,
      stock: Number(item.stock) || 0,
      imagen: item.imagen || '',
      tipo_etiqueta: item.tipo_etiqueta || 'General'
    };
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelarEdicion() {
    this.modoEdicion = false;
    this.productoEditandoId = null;
    this.nuevo = this.productoVacio(this.categoriaActiva);
  }

  async eliminarProducto(item: any) {
    const ok = await this.toast.confirmar(
      `¿Eliminar "${item.titulo || item.nombre}" del catálogo? Esta acción no se puede deshacer.`,
      { textoConfirmar: 'Eliminar' }
    );
    if (!ok) return;
    this.http.delete(`${this.apiUrl}/${item.id}`).subscribe({
      next: () => {
        this.toast.info('Producto eliminado.');
        this.cargarCatalogo();
      },
      error: (err) => this.toast.error(err?.error?.error || 'No se pudo eliminar el producto.')
    });
  }
}
