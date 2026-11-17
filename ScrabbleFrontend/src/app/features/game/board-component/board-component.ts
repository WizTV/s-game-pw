import { Component, inject } from '@angular/core';
import { GameService } from '../../../core/services/game-service';
import { TileComponent } from '../../../shared/components/tile-component/tile-component';
import { BOARD_LAYOUT } from '../../../core/constants/board-layout';
import { ScoreService } from '../../../core/services/score-service';

@Component({
    imports: [TileComponent],
    selector: 'app-board-component',
    styleUrl: './board-component.css',
    templateUrl: './board-component.html',
})
export class BoardComponent {
    private gameService = inject(GameService);
    private scoreService = inject(ScoreService);

    get board() {
        return this.gameService.board();
    }
    get layout() {
        return BOARD_LAYOUT;
    }
    readonly pendingIndices = this.gameService.pendingIndices;
    readonly canPlay = this.gameService.canPlay;

    cellLabel(index: number): string {
        const tile = this.board[index];
        return `${String.fromCharCode(65 + index % 15)}${Math.floor(index / 15) + 1}: ${
            tile ? `${tile.letter}, ${tile.points} pkt${this.isPending(index) ? ', cofnij płytkę' : ''}` :
            this.getPremiumLabel(index) || 'puste pole'}`;
    }

    getPremiumLabel(index: number): string {
        return this.scoreService.getLayoutDisplayText(index);
    }

    isPending(index: number): boolean {
        return this.pendingIndices().has(index);
    }

    onCellClick(index: number): void {
        const cell = this.gameService.board()[index];
        if (cell && this.isPending(index)) {
            this.gameService.returnTileFromBoard(index);
            return;
        }
        if (!cell) {
            this.gameService.placeSelectedOnCell(index);
        }
    }

    onDragOver(index: number, event: DragEvent): void {
        if (this.canPlay() && !this.gameService.board()[index]) {
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
        }
    }

    onDrop(index: number, event: DragEvent): void {
        event.preventDefault();
        const tileId = event.dataTransfer?.getData('text/plain');
        if (tileId) {
            this.gameService.placeTileOnCell(index, tileId);
        }
    }

    // Pending tiles on the board can be dragged to another cell or back to the rack
    onPendingDragStart(tileId: string, event: DragEvent): void {
        if (event.dataTransfer) {
            event.dataTransfer.setData('text/plain', tileId);
            event.dataTransfer.effectAllowed = 'move';
        }
    }
}
