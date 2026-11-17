import { Component, inject, OnInit } from '@angular/core';
import { BoardComponent } from '../board-component/board-component';
import { RackComponent } from '../rack-component/rack-component';
import { ScoreComponent } from '../score-component/score-component';
import { HistoryComponent } from '../history-component/history-component';
import { GameService } from '../../../core/services/game-service';
import { POLISH_ALPHABET } from '../../../core/services/game-service';
import { FormsModule } from '@angular/forms';
import { GameMode } from '../../../core/models/game-api-model';

@Component({
  imports: [BoardComponent, RackComponent, ScoreComponent, HistoryComponent, FormsModule],
  selector: 'app-game-component',
  standalone: true,
  styleUrl: './game-component.css',
  templateUrl: './game-component.html',
})
export class GameComponent implements OnInit {
  readonly gameService = inject(GameService);
  readonly alphabet = [...POLISH_ALPHABET];
  mode: GameMode = 'local';
  name = 'Gracz 1';
  roomCode = '';
  showMenu = false;
  confirmResign = false;
  showRules = false;

  readonly message = this.gameService.message;

  ngOnInit(): void {
    void this.gameService.restoreSession();
  }

  async start(join = false): Promise<void> {
    if (await this.gameService.startGame(this.mode, this.name, join ? this.roomCode : '')) this.showMenu = false;
  }

  async resign(): Promise<void> {
    this.confirmResign = false;
    await this.gameService.resign();
  }
}
