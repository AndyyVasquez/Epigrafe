import { TestBed } from '@angular/core/testing';
import { EstadoAppComponent } from './estado-app';

describe('EstadoAppComponent (avisos de la PWA)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('muestra el aviso al perder la conexión y lo quita al volver', async () => {
    const fixture = TestBed.createComponent(EstadoAppComponent);
    await fixture.whenStable();
    const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(texto()).toContain('Sin conexión');

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    fixture.detectChanges();
    expect(texto()).not.toContain('Sin conexión');
  });

  it('ofrece instalar cuando el navegador lo permite y respeta "no mostrar de nuevo"', async () => {
    localStorage.clear();
    const fixture = TestBed.createComponent(EstadoAppComponent);
    await fixture.whenStable();
    const evento = Object.assign(new Event('beforeinstallprompt'), {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(evento);
    fixture.detectChanges();
    expect(fixture.componentInstance.puedeInstalar()).toBe(true);

    fixture.componentInstance.ocultarInstalar();
    expect(localStorage.getItem('epigrafe_instalar_oculto')).toBe('1');
    expect(fixture.componentInstance.puedeInstalar()).toBe(false);
  });
});
