import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BannerSeguimientoComponent } from './banner-seguimiento';

describe('BannerSeguimientoComponent', () => {
  let component: BannerSeguimientoComponent;
  let fixture: ComponentFixture<BannerSeguimientoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BannerSeguimientoComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(BannerSeguimientoComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
