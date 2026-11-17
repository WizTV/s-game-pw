import { Component, inject } from '@angular/core';
import { GameService } from '../../../core/services/game-service';

@Component({
  imports: [],
  selector: 'app-history-component',
  styleUrl: './history-component.css',
  templateUrl: './history-component.html',
})
export class HistoryComponent {
  private gameService = inject(GameService);

  readonly history = this.gameService.history;
}
