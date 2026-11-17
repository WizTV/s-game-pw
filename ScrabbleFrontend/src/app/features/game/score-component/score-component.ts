import { Component, inject } from '@angular/core';
import { GameService } from '../../../core/services/game-service';

@Component({
  imports: [],
  selector: 'app-score-component',
  styleUrl: './score-component.css',
  templateUrl: './score-component.html',
})
export class ScoreComponent {
  private gameService = inject(GameService);

  readonly scores = this.gameService.scores;
  readonly currentPlayer = this.gameService.currentPlayer;
  readonly lastMove = this.gameService.lastMove;
  readonly isGameOver = this.gameService.isGameOver;
  readonly names = this.gameService.names;

  get winnerText(): string {
    return this.gameService.getWinnerText();
  }

}
