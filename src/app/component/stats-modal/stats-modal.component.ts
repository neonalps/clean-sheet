import { CommonModule } from '@angular/common';
import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ModalComponent } from "@src/app/component/modal/modal.component";
import { GamesPlayedService, GetPlayerGamesPlayedResponse } from '@src/app/module/games-played/service';
import { I18nPipe } from '@src/app/module/i18n/i18n.pipe';
import { groupBy } from '@src/app/util/array';
import { Subject, takeUntil } from 'rxjs';
import { UiIconComponent } from "@src/app/component/ui-icon/icon.component";
import { BasicGame, GameStatus, ScoreTuple, UiPerson, UserBasicGame } from '@src/app/model/game';
import { getGameResult } from '@src/app/module/game/util';
import { PersonId } from '@src/app/util/domain-types';
import { GamePlayedFilterOptions } from '@src/app/model/game-played';
import { ModalService } from '@src/app/module/modal/service';
import { environment } from "@src/environments/environment";
import { ScoreFormatter } from '@src/app/module/game/score-formatter';
import { ensureNotNullish, isDefined, isNotDefined } from '@src/app/util/common';
import { CheckboxSliderComponent } from "@src/app/component/checkbox-slider/checkbox-slider.component";
import { getPersonName } from '@src/app/util/domain';
import { UiIconDescriptor } from '@src/app/model/icon';
import { getRandomNumberBetween } from '@src/app/util/random';
import { EmptyStateComponent } from '@src/app/component/empty-state/empty-state.component';
import { FieldWithBallComponent } from '@src/app/icon/field-with-ball/field-with-ball.component';
import { Nullish } from '@src/app/util/types';
import { TranslationService } from '@src/app/module/i18n/translation.service';
import { PaginatedResponse } from '@src/app/model/pagination';
import { GameService } from '@src/app/module/game/service';

export type StatsModalPayload = {
  person: Nullish<UiPerson>;
  filterOptions?: GamePlayedFilterOptions;
  showLoadingSkeleton?: boolean;
  hidePerson?: boolean;
  titleI18nKey?: string;
};

type SeasonGamesPlayed = {
  seasonName: string;
  gamesPlayed: GetPlayerGamesPlayedResponse[];
}

@Component({
  selector: 'app-stats-modal',
  imports: [CommonModule, I18nPipe, ModalComponent, UiIconComponent, CheckboxSliderComponent, EmptyStateComponent, FieldWithBallComponent],
  templateUrl: './stats-modal.component.html'
})
export class StatsModalComponent implements OnInit, OnDestroy {

  readonly isLoading = signal(true);
  readonly isMoreAvailable = signal(false);
  readonly modalIcon = signal<UiIconDescriptor | null>(null);
  readonly modalTitle = signal('');
  readonly showLoadingSkeleton = signal(false);
  readonly showSubstituteGames = signal(false);
  readonly includeSubstituteGames = signal(false);
  readonly skeletonRows = [...Array(getRandomNumberBetween(3, 8)).keys()];
  readonly iconColor = signal('red');

  readonly groupedGamesPlayed = signal<SeasonGamesPlayed[]>([]);

  private readonly modalPayload = signal<StatsModalPayload | null>(null);
  private readonly nextPageKey = signal<string | null>(null);

  private readonly gameService = inject(GameService);
  private readonly gamesPlayedService = inject(GamesPlayedService);
  private readonly modalService = inject(ModalService);
  private readonly scoreFormatter = inject(ScoreFormatter);
  private readonly translationService = inject(TranslationService);

  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.modalService.statsModalPayload$
      .pipe(takeUntil(this.destroy$))
      .subscribe(payload => {
        const hasPerson = isDefined(payload.person);

        if (hasPerson) {
          const person = ensureNotNullish(payload.person);
          this.modalTitle.set(getPersonName(person));
          this.modalIcon.set(person.avatar ? { type: 'person', content: person.avatar } : null);
          this.loadGamesStats(person.personId, payload.filterOptions);
        } else {
          this.modalTitle.set(this.translationService.translate(ensureNotNullish(payload.titleI18nKey, "if no person is passed, an i18n key must be passed for the modal title")));
          this.modalIcon.set(null);
          this.loadGamesStats(null, payload.filterOptions);
        }

        this.showLoadingSkeleton.set(payload.showLoadingSkeleton ?? false);
        this.showSubstituteGames.set(!payload.person && payload.filterOptions?.minutesPlayed === '+0');
        this.modalPayload.set(payload);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onIncludeSubstituteGamesChange(includeSubstituteGames: boolean) {
    this.includeSubstituteGames.set(includeSubstituteGames);

    const currentPayload = ensureNotNullish(this.modalPayload());

    const requestPayload = { ...currentPayload.filterOptions };
    if (includeSubstituteGames && requestPayload) {
      requestPayload.gamesPlayed = '1';
      delete requestPayload?.minutesPlayed;
    }

    const personId = ensureNotNullish(currentPayload.person).personId;
    this.groupedGamesPlayed.set([]);
    this.loadGamesStats(personId, requestPayload);
  }

  private loadGamesStats(personId: Nullish<PersonId>, filterOptions?: GamePlayedFilterOptions) {
    this.isLoading.set(true);
    
    if (isDefined(personId)) {
      // load games played stats for a player
      this.gamesPlayedService.getForPlayer(personId, filterOptions).pipe(takeUntil(this.destroy$)).subscribe({
        next: (value) => {
          this.onPlayerStatsDataReceived(value);
        },
        error: (error) => {
          console.error(error);
        }
      });
    } else {
      // load games attended/starred
      this.gameService.getPaginated(filterOptions).pipe(takeUntil(this.destroy$)).subscribe({
        next: (value) => {
          this.onAccountStatsDataReceived(value);
        },
        error: (error) => {
          console.error(error);
        }
      })
    }
    
  }

  getResult(score: ScoreTuple | null): string {
      return this.scoreFormatter.format(score);
    }
  
  getGameScoreBeforePso(game: BasicGame) {
    if (game.status === GameStatus.Scheduled) {
      return "-";
    }

    return this.getResult(getGameResult(game, false));
  }

  getGameScoreAfterPso(game: BasicGame) {
    return this.getResult(getGameResult(game, true));
  }

  getResultTendencyClass(game: BasicGame): string {
    return `result-tendency-${game.resultTendency}`;
  }

  getNumberArray(goalsScored?: number): number[] {
    return [...Array(goalsScored ?? 0).keys()];
  }

  getMultipleIconPositionModifiers(idx: number, total: number): string[] {
    if (total === 0) {
      return [];
    }

    const modifiers: string[] = [];

    if (idx > 0) {
      modifiers.push(`left-neg-${idx * 8}`);
    }

    if ((idx + 1) === total) {
      modifiers.push(`mr-2`);
    }

    return modifiers;
  }

  onGameClicked(game: BasicGame) {
    window.open(`${environment.frontendBaseUrl}/game/${game.id}`, '_blank');
  }

  getPenaltiesMissed(item: GetPlayerGamesPlayedResponse): number {
    if (isNotDefined(item.regulationPenaltiesTaken)) {
      return 0;
    }

    return item.regulationPenaltiesTaken[0] - item.regulationPenaltiesTaken[1];
  }

  getPenaltiesSaved(item: GetPlayerGamesPlayedResponse): number {
    if (isNotDefined(item.regulationPenaltiesFaced)) {
      return 0;
    }

    return item.regulationPenaltiesFaced[1];
  }

  triggerLoadMore() {
    const next = this.nextPageKey();
    const payload = this.modalPayload();
    if (next === null || payload === null) {
      return;
    }

    const hasPerson = isDefined(payload.person);
    this.loadGamesStats(hasPerson ? (payload.person as UiPerson).personId : null, { nextPageKey: next });
  }

  private onPlayerStatsDataReceived(incoming: PaginatedResponse<GetPlayerGamesPlayedResponse>) {
    const groupedResponse = groupBy(incoming.items, item => item.game.season.name);
          
    for (const seasonName of groupedResponse.keys()) {
      const existing = this.groupedGamesPlayed().find(item => item.seasonName === seasonName);
      if (existing) {
        existing.gamesPlayed.push(...(groupedResponse.get(seasonName) || []));
      } else {
        this.groupedGamesPlayed.update(current => {
            return [...current, {
              seasonName: seasonName,
              gamesPlayed: groupedResponse.get(seasonName) || [],
            }];
        });
      }
    }

    this.showLoadingSkeleton.set(false);
    this.isLoading.set(false);
    this.nextPageKey.set(incoming.nextPageKey ?? null);
    this.isMoreAvailable.set(isDefined(incoming.nextPageKey));
  }

  private onAccountStatsDataReceived(incoming: PaginatedResponse<UserBasicGame>) {
    // we simply modify the response so it works the same as for player stats
    const transformedItems = incoming.items.map(item => ({ game: item }));

    this.onPlayerStatsDataReceived({
      items: transformedItems,
      nextPageKey: incoming.nextPageKey,
    });
  }

}
