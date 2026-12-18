import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { I18nPipe } from '@src/app/module/i18n/i18n.pipe';
import { GameRecordSummaryComponent } from '@src/app/component/game-record-summary/game-record-summary.component';
import { BasicGame, GameStatus, RecordSummary, Tendency } from '@src/app/model/game';
import { GameRecordService } from '@src/app/module/game-record/service';
import { BehaviorSubject, filter, map, Observable, of, Subject, take, takeUntil } from 'rxjs';
import { ScrollNearEndDirective } from '@src/app/directive/scroll-near-end/scroll-near-end.directive';
import { GameOverviewComponent } from '@src/app/component/game-overview/game-overview.component';
import { Router } from '@angular/router';
import { navigateToGameWithoutDetails } from '@src/app/util/router';
import { FilterButtonComponent } from '@src/app/component/filter-button/filter-button.component';
import { SelectComponent } from '@src/app/component/select/select.component';
import { SelectOption } from '@src/app/component/select/option';
import { SortOrder } from '@src/app/model/pagination';
import { TranslationService } from '@src/app/module/i18n/translation.service';
import { GameListFilterItem, GameListFilterType } from '@src/app/module/filter/service';
import { ModalService } from '@src/app/module/modal/service';
import { convertGameFiltersToGamesRequestParams, getGameListFilterTypeOptions, hasNonEmptyFilters } from '@src/app/module/filter/game-list-filter';
import { ensureNotNullish, isDefined } from '@src/app/util/common';
import { FilterGameListPayload } from '@src/app/component/modal-game-list-filter/modal-game-list-filter.component';
import { LocalStorageStorageProvider } from '@src/app/module/storage/local-storage';
import { Nullish } from '@src/app/util/types';
import { GamePlayedFilterOptions } from '@src/app/model/game-played';
import { GameService, GetGamesRequest } from '@src/app/module/game/service';
import { CompetitionService } from '@src/app/module/competition/service';
import { BasicCompetition } from '@src/app/model/competition';

@Component({
  selector: 'app-games-attended',
  imports: [I18nPipe, GameRecordSummaryComponent, ScrollNearEndDirective, GameOverviewComponent, FilterButtonComponent, SelectComponent],
  templateUrl: './games-attended.component.html'
})
export class GamesAttendedComponent implements OnInit, OnDestroy {

  private static readonly STORAGE_KEY_GAMES_ATTENDED_FILTER = 'filterGamesAttended';

  private readonly competitionService = inject(CompetitionService);
  private readonly gameService = inject(GameService);
  private readonly gameRecordService = inject(GameRecordService);
  private readonly localStorageService = inject(LocalStorageStorageProvider);
  private readonly modalService = inject(ModalService);
  private readonly router = inject(Router);
  private readonly translationService = inject(TranslationService);

  readonly defaultSortOrder$ = new BehaviorSubject<SelectOption>({
    id: SortOrder.Descending,
    name: this.translationService.translate('games.latestFirst'),
  });

  readonly currentlyShowingText = signal('');
  readonly gameListFilters = signal<GameListFilterItem[]>([]);
  readonly games = signal<BasicGame[]>([]);
  readonly isGameRecordLoading = signal(false);
  readonly isGameListLoading = signal(false);
  readonly latestGamesFirst = signal(true);
  readonly recordSummary = signal<RecordSummary>({
    win: 0,
    draw: 0,
    loss: 0,
    gameCount: 0,
    avgPointsFixed: '0',
  });
  readonly isLoading = computed(() => this.isGameRecordLoading() || this.isGameListLoading());
  readonly isFiltering = computed(() => {
    return !this.isLoading() && this.gameListFilters().length > 0;
  });
  
  private readonly cachedCompetitions = signal<BasicCompetition[]>([]);
  private readonly hasLoadedAtLeastOnce = signal(false);
  private readonly isCurrentlyLoadingMore = signal(false);
  private readonly isLoadingMoreAvailable = signal(false);
  private readonly nextPageKey = signal<Nullish<string>>(null);
  private readonly hasNextPage = signal(true);
  private readonly pageSize = signal(30);
  private readonly sortOrder = computed<SortOrder>(() => this.latestGamesFirst() ? SortOrder.Descending : SortOrder.Ascending);

  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.loadGameRecordData();
    this.loadGameList();

    this.competitionService.getOrderedCompetitionsFromCache().pipe(takeUntil(this.destroy$)).subscribe(competitions => this.cachedCompetitions.set(competitions));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  getSortOrderOptions(): Observable<SelectOption[]> {
    return of([
      {
        id: SortOrder.Ascending,
        name: this.translationService.translate('games.oldestFirst'),
      },
      {
        id: SortOrder.Descending,
        name: this.translationService.translate('games.latestFirst'),
      },
    ]);
  }

  onNearEndScroll(): void {
    if (this.isLoadingMoreAvailable() && !this.isCurrentlyLoadingMore()) {
      this.isCurrentlyLoadingMore.set(true);
      this.loadGameList();
      this.isCurrentlyLoadingMore.set(false);
    }
  }

  onLatestGamesFirstChanged(newValue: boolean): void {
    this.latestGamesFirst.set(newValue);
  }

  onSortOrderChanged(selectedOption: SelectOption): void {
    this.latestGamesFirst.set(selectedOption.id === SortOrder.Descending);

    if (this.hasLoadedAtLeastOnce()) {
      this.resetPagination();
      this.loadGameRecordData();
      this.loadGameList();
    }
  }

  resetFilters(): void {
    this.gameListFilters.set([]);
    this.localStorageService.remove(GamesAttendedComponent.STORAGE_KEY_GAMES_ATTENDED_FILTER);
    
    this.resetPagination();
    this.loadGameRecordData();
    this.loadGameList();
  }

  resetPagination(): void {
    this.nextPageKey.set(null);
    this.hasNextPage.set(true);
    this.games.set([]);
  }

  setAndApplyGameFilters(filters: GameListFilterItem[]) {
    const previousFilters = this.gameListFilters();
    const updatedFilters = [...filters];

    if (previousFilters.length === updatedFilters.length && previousFilters.every(item => updatedFilters.some(innerItem => innerItem.id === item.id && item.value === innerItem.value))) {
      return;
    }

    if (hasNonEmptyFilters(updatedFilters)) {
      this.gameListFilters.set(updatedFilters);
      this.localStorageService.set(GamesAttendedComponent.STORAGE_KEY_GAMES_ATTENDED_FILTER, updatedFilters);
      this.currentlyShowingText.set(this.translationService.translate('list.currentlyActiveFilters', { plural: updatedFilters.length }));
    }

    this.resetPagination();
    this.loadGameRecordData();
    this.loadGameList();
  }

  showFilterModal() {
    this.modalService.showFilterGameListModal({
      availableFilterTypeOptions: getGameListFilterTypeOptions(this.translationService).filter(item => ![GameListFilterType.ComeFromBehindWin, GameListFilterType.LossAfterLead, GameListFilterType.LossInInjuryTime, GameListFilterType.WinInInjuryTime, GameListFilterType.AccountAttended, GameListFilterType.AccountStarred].includes(item.id as GameListFilterType)),
      gameListFilterItems: this.gameListFilters(),
      showCurrentLeagueSeasonQuickFilter: true,
    }).pipe(
        filter(event => event.type === 'confirm'),
        map(event => ensureNotNullish(event.value) as FilterGameListPayload),
        takeUntil(this.destroy$),
    ).subscribe(value => {
      this.setAndApplyGameFilters([...value.gameListFilterItems]);
    });
  }

  showStatsModal(tendency: Nullish<Tendency>): void {
    const filterOptions: GamePlayedFilterOptions = {
      hasAccountAttended: true,
    }

    if (isDefined(tendency)) {
      filterOptions.tendency = tendency;
    }

    this.modalService.showStatsModal({
      person: null,
      filterOptions,
      showLoadingSkeleton: true,
      titleI18nKey: 'myGames.attended',
    }).pipe(
      takeUntil(this.destroy$),
    ).subscribe();
  }

  triggerNavigateToGame(game: BasicGame): void {
    navigateToGameWithoutDetails(this.router, game.id, game.season.id);
  }

  private loadGameRecordData() {
    if (this.isGameRecordLoading()) {
      console.warn(`Game record is already loading`);
      return;
    }

    this.isGameRecordLoading.set(true);
    
    this.gameRecordService.getGameRecord({
      ...convertGameFiltersToGamesRequestParams(this.gameListFilters(), this.cachedCompetitions()),
      status: GameStatus.Finished,
      hasAccountAttended: true,
    }).pipe(
      take(1),
    ).subscribe({
      next: summary => {
        this.recordSummary.set(summary);
        this.isGameRecordLoading.set(false);
      },
      error: err => {
        console.error(err);
        this.isGameRecordLoading.set(false);
      }
    });
  }

  private loadGameList() {
    if (this.isGameListLoading()) {
      console.warn(`Game list is already loading`);
      return;
    }

    this.isGameListLoading.set(true);

    const pageSize = this.pageSize();
    const currentNextPageKey = this.nextPageKey();
    const nextPageRequestParams = isDefined(currentNextPageKey) ? { nextPageKey: currentNextPageKey } : { 
      limit: pageSize, 
      order: this.sortOrder(), 
      status: GameStatus.Finished,
      hasAccountAttended: true,
    };

    const getGameTableRequest: GetGamesRequest = {
      ...convertGameFiltersToGamesRequestParams(this.gameListFilters(), this.cachedCompetitions()),
      ...nextPageRequestParams,
    };

    this.gameService.getPaginated(getGameTableRequest)
      .pipe(
        take(1),
      ).subscribe({
        next: response => {
          this.games.update(current => [...current, ...response.items]);
          this.hasLoadedAtLeastOnce.set(true);
          this.nextPageKey.set(response.nextPageKey);
          this.hasNextPage.set(isDefined(response.nextPageKey));
          this.isLoadingMoreAvailable.set(response.items.length >= pageSize);
          this.isGameListLoading.set(false);
        },
        error: err => {
          console.error(err);
          this.isGameListLoading.set(false);
        },
      });
  }

}
