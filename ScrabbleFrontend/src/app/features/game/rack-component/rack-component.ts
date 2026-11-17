import { Component, inject, computed } from '@angular/core';
import { TileComponent } from '../../../shared/components/tile-component/tile-component';
import { GameService } from '../../../core/services/game-service';

@Component({
  imports: [TileComponent],
  selector: 'app-rack-component',
  styleUrl: './rack-component.css',
  templateUrl: './rack-component.html',
})
export class RackComponent {
  private gameService = inject(GameService);

  readonly rack = this.gameService.rack;
  readonly selectedIds = this.gameService.selectedIds;
  readonly bagCount = this.gameService.bagCount;
  readonly hasPending = this.gameService.hasPending;
  readonly canExchange = this.gameService.canExchange;
  readonly canPlay = this.gameService.canPlay;
  readonly busy = this.gameService.busy;
  readonly preview = this.gameService.preview;

  shuffle(): void { this.gameService.shuffleRack(); }

  readonly selectedCount = computed(() => this.selectedIds().size);

  // Fill rack to 7 slots with empty placeholders
  readonly emptySlots = computed(() => {
    const count = 7 - this.rack().length;
    return Array.from({ length: Math.max(0, count) }, (_, i) => i);
  });

  isSelected(tileId: string): boolean {
    return this.selectedIds().has(tileId);
  }

  toggleSelection(tileId: string): void {
    this.gameService.toggleTileSelection(tileId);
  }

  clearSelection(): void {
    this.gameService.clearSelection();
  }

  confirmMove(): void {
    this.gameService.confirmMove();
  }

  cancelMove(): void {
    this.gameService.cancelMove();
  }

  exchange(): void {
    this.gameService.exchangeSelected();
  }

  skipTurn(): void {
    this.gameService.skipTurn();
  }

  // Drag & drop — rack tiles are drag sources
  onDragStart(tileId: string, event: DragEvent): void {
    if (event.dataTransfer) {
      event.dataTransfer.setData('text/plain', tileId);
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  // The tray is also a drop target for returning pending tiles
  onDragOverRack(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  onDropOnRack(event: DragEvent): void {
    event.preventDefault();
    const tileId = event.dataTransfer?.getData('text/plain');
    if (tileId) {
      this.gameService.returnPendingToRack(tileId);
    }
  }
}
