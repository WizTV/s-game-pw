import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should redirect the default route to the game page', async () => {
    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create();
    await router.navigateByUrl('/');
    await harness.fixture.whenStable();
    expect(router.url).toBe('/game');
    const compiled = harness.fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Przy jednym stole');
    expect(compiled.textContent).toContain('Z komputerem');
    expect(compiled.textContent).toContain('Ze znajomym online');
  });
});
