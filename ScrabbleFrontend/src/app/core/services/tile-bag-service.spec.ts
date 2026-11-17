import { TestBed } from '@angular/core/testing';
import { TileBagService } from './tile-bag-service';

describe('TileBagService', () => {
    let service: TileBagService;

    beforeEach(() => {
        TestBed.configureTestingModule({});
        service = TestBed.inject(TileBagService);
        service.reset();
    });

    it('starts with 100 tiles', () => {
        expect(service.count).toBe(100);
    });

    it('keeps the Polish letter distribution', () => {
        const letters = service.bagState().map((t) => t.letter);
        expect(letters.filter((l) => l === 'A').length).toBe(9);
        expect(letters.filter((l) => l === 'I').length).toBe(8);
        expect(letters.filter((l) => l === 'E').length).toBe(7);
        expect(letters.filter((l) => l === 'O').length).toBe(6);
        expect(letters.filter((l) => l === 'Ł').length).toBe(2);
        expect(letters.filter((l) => l === 'Ć').length).toBe(1);
        expect(letters.filter((l) => l === 'Ź').length).toBe(1);
        expect(letters.filter((l) => l === '').length).toBe(2);
    });

    it('draws tiles and reduces the count', () => {
        const drawn = service.draw(7);
        expect(drawn).toHaveLength(7);
        expect(service.count).toBe(93);
    });

    it('returns fewer tiles than requested when the bag runs dry', () => {
        service.draw(99);
        expect(service.count).toBe(1);
        const drawn = service.draw(3);
        expect(drawn).toHaveLength(1);
        expect(service.count).toBe(0);
        expect(service.draw(1)).toHaveLength(0);
    });

    it('returns tiles to the bag', () => {
        const drawn = service.draw(5);
        expect(service.count).toBe(95);
        service.returnTiles(drawn);
        expect(service.count).toBe(100);
    });
});
