import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptor } from './auth.interceptor';
import { API_BASE, AuthService } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let control: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    control = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => control.verify());

  it('agrega el token Bearer a las peticiones de la API', () => {
    localStorage.setItem('token', 'abc123');
    http.get(`${API_BASE}/pedidos`).subscribe();
    expect(control.expectOne(`${API_BASE}/pedidos`).request.headers.get('Authorization')).toBe('Bearer abc123');
  });

  it('nunca envía el token a otros dominios', () => {
    localStorage.setItem('token', 'abc123');
    http.get('https://otro-sitio.example/datos').subscribe();
    expect(control.expectOne('https://otro-sitio.example/datos').request.headers.has('Authorization')).toBe(false);
  });

  it('no agrega token al login', () => {
    localStorage.setItem('token', 'viejo');
    http.post(`${API_BASE}/auth/login`, {}).subscribe();
    expect(control.expectOne(`${API_BASE}/auth/login`).request.headers.has('Authorization')).toBe(false);
  });

  it('un 401 con token limpia la sesión local (token revocado o caducado)', () => {
    localStorage.setItem('token', 'revocado');
    localStorage.setItem('usuario', '{"nombre":"Ana"}');
    const limpiar = vi.spyOn(auth, 'limpiarSesionLocal');
    http.get(`${API_BASE}/pedidos`).subscribe({ error: () => undefined });
    control.expectOne(`${API_BASE}/pedidos`).flush({ error: 'x' }, { status: 401, statusText: 'Unauthorized' });
    expect(limpiar).toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('un 403 (sin permiso) no cierra la sesión', () => {
    localStorage.setItem('token', 'valido');
    http.get(`${API_BASE}/admin/usuarios`).subscribe({ error: () => undefined });
    control.expectOne(`${API_BASE}/admin/usuarios`).flush({}, { status: 403, statusText: 'Forbidden' });
    expect(localStorage.getItem('token')).toBe('valido');
  });
});
