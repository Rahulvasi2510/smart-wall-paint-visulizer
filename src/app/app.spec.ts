import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';

describe('App', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  it('renders the paint studio and its initial color palette', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('Make room for');
    expect(element.querySelector('canvas')).not.toBeNull();
    expect(element.querySelectorAll('.swatch-button').length).toBeGreaterThan(0);
    expect(fixture.componentInstance.selectedColor.name).toBe('Misty Morning');
  });
});
