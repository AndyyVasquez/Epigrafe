// Proveedores comunes para las pruebas unitarias (ng test).
// Los componentes usan router, HttpClient y la configuración regional es-MX; sin esto
// cada prueba "should create" fallaba con NG0201 (No provider found for ActivatedRoute).
import { LOCALE_ID } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeEsMx from '@angular/common/locales/es-MX';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

registerLocaleData(localeEsMx);

const providers = [
  provideRouter([]),
  provideHttpClient(),
  // Ninguna prueba sale a la red: las peticiones quedan en el backend de pruebas
  provideHttpClientTesting(),
  { provide: LOCALE_ID, useValue: 'es-MX' },
];

export default providers;
