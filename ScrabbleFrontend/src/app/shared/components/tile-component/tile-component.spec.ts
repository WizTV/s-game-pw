import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TileComponent } from './tile-component';

describe('TileComponent', () => {
  let component: TileComponent;
  let fixture: ComponentFixture<TileComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TileComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(TileComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('letter', 'A');
    fixture.componentRef.setInput('points', 1);
    fixture.componentRef.setInput('color', '#f5e6ca');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render the letter and its points', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.letter')?.textContent).toBe('A');
    expect(compiled.querySelector('.points')?.textContent).toBe('1');
  });
});
