import { CommonModule, ViewportScroller } from '@angular/common';
import { Component, inject, OnDestroy, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, Scroll } from '@angular/router';
import { SmallClub } from '@src/app/model/club';
import { BasicGame, DetailedGame, GameAbsence, GameAbsenceReason, GameStatus, MatchdayDetails, PotentialGameAbsence, ScoreTuple, Tendency, UiGame, UiGamePlayer, UiScoreBoardItem } from '@src/app/model/game';
import { GameResolver } from '@src/app/module/game/resolver';
import { convertToUiGame, getGameResult } from '@src/app/module/game/util';
import { ensureNotNullish, isDefined, isNotDefined, processTranslationPlaceholders } from '@src/app/util/common';
import { navigateToClub, navigateToCompetition, navigateToGameWithoutDetails, navigateToModifyGame, navigateToPerson, navigateToSeasonGames, navigateToVenue, parseUrlSlug, PATH_PARAM_GAME_ID, replaceHash } from '@src/app/util/router';
import { BehaviorSubject, combineLatest, debounceTime, filter, map, Subject, switchMap, take, takeUntil } from 'rxjs';
import { LargeClubComponent } from "@src/app/component/large-club/large-club.component";
import { TabItemComponent } from "@src/app/component/tab-item/tab-item.component";
import { TabGroupComponent } from '@src/app/component/tab-group/tab-group.component';
import { GameEventsComponent } from "@src/app/component/game-events/game-events.component";
import { API_FIELD_TRANSLATION_PREFIX, TranslationService } from '@src/app/module/i18n/translation.service';
import { environment } from '@src/environments/environment';
import { COLOR_GOLD, COLOR_LIGHT_GREY } from '@src/styles/constants';
import { FormatNumberPipe } from '@src/app/pipe/format-number.pipe';
import { getNumberOfDaysBetween, isToday } from '@src/app/util/date';
import { I18nPipe } from '@src/app/module/i18n/i18n.pipe';
import { GameLineupComponent } from "@src/app/component/game-lineup/game-lineup.component";
import { TrophyIconComponent } from "@src/app/icon/trophy/trophy.component";
import { ClubResolver } from '@src/app/module/club/resolver';
import { GamePerformanceTrendComponent } from "@src/app/component/game-performance-trend/game-performance-trend.component";
import { Chip } from '@src/app/component/chip/chip.component';
import { GameId, SeasonId } from '@src/app/util/domain-types';
import { RoundInformationComponent } from "@src/app/component/round-information/round-information.component";
import { MatchdayDetailsService } from '@src/app/module/game/matchday-details-service';
import { ToastService } from '@src/app/module/toast/service';
import { ContextMenuSection, ContextMenuComponent, ContextMenuItem } from "@src/app/component/context-menu/context-menu.component";
import { AuthService } from '@src/app/module/auth/service';
import { AccountRole } from '@src/app/model/auth';
import { GameService } from '@src/app/module/game/service';
import { ModalService } from '@src/app/module/modal/service';
import { UiIconComponent } from "@src/app/component/ui-icon/icon.component";
import { ScoreFormatter } from '@src/app/module/game/score-formatter';
import { GameMinuteFormatter } from '@src/app/module/game/minute-formatter';
import { SeasonGamesService } from '@src/app/module/season-games/service';
import { CheckboxStarComponent } from "@src/app/component/checkbox-star/checkbox-star.component";
import { CheckboxEyeComponent } from "@src/app/component/checkbox-eye/checkbox-eye.component";
import { AccountGameInformationService } from '@src/app/module/account/game-information';
import { Person } from '@src/app/model/person';
import { getDisplayName } from '@src/app/util/domain';
import { SmallCompetition } from '@src/app/model/competition';
import { AbsenceListComponent } from "@src/app/component/absence-list/absence-list.component";
import { PersonCardComponent } from "@src/app/component/person-card/person-card.component";
import { HasRoleDirective } from '@src/app/module/auth/has-role.directive';
import { GameAbsenceService } from '@src/app/module/game-absence/service';
import { AbsenceListEditorComponent } from "@src/app/component/absence-list-editor/absence-list-editor.component";
import { ButtonComponent } from "@src/app/component/button/button.component";
import { SquadService } from '@src/app/module/squad/service';
import { EditorPerson, GameAbsenceEditorItem } from '@src/app/component/absence-list-editor-item/absence-list-editor-item.component';

export type GameRouteState = {
  game: DetailedGame;
}

@Component({
  selector: 'app-game',
  imports: [
    CommonModule,
    I18nPipe,
    LargeClubComponent,
    TabGroupComponent,
    TabItemComponent,
    GameEventsComponent,
    FormatNumberPipe,
    GameLineupComponent,
    TrophyIconComponent,
    GamePerformanceTrendComponent,
    RoundInformationComponent,
    ContextMenuComponent,
    UiIconComponent,
    CheckboxStarComponent,
    CheckboxEyeComponent,
    AbsenceListComponent,
    PersonCardComponent,
    HasRoleDirective,
    AbsenceListEditorComponent,
    ButtonComponent
],
  templateUrl: './game.component.html',
  styleUrl: './game.component.css'
})
export class GameComponent implements OnDestroy {

  private static readonly KEY_GAME_DELETE = "game-delete";
  private static readonly KEY_GAME_EDIT = "game-edit";
  private static readonly KEY_GAME_IMPORT = "game-import";

  private static readonly GAME_IMPORT_THRESHOLD_MILLISECONDS = 7_200_000;  // 2 hours

  game: DetailedGame | null = null;
  uiGame!: UiGame;

  readonly isLoading = signal(true);

  readonly activeTab = signal<string | null>(null);
  readonly lastGamesAgainstClub$ = new Subject<BasicGame[]>;
  readonly performanceTrendAgainstClub = signal<BasicGame[]>([]);
  readonly isContextMenuVisible = signal(false);
  readonly gameContextMenuOptions = signal<ContextMenuSection[]>([]);

  private readonly previousLeg = signal<DetailedGame | null>(null);

  readonly colorLightGrey = COLOR_LIGHT_GREY;
  readonly colorGold = COLOR_GOLD;

  readonly absentPlayers = signal<GameAbsence[]>([]);
  readonly attendChecked = signal(false);
  readonly starChecked = signal(false);
  readonly isMatchdayTabVisible = signal(true);
  readonly referee = signal<Person | null>(null);

  readonly currentGameId = signal<GameId>(0);
  readonly editGameAbsencesAvailable = signal(false);
  readonly editGameAbsencesMode = signal(false);
  readonly editGameAbsencesCurrentValue = signal<GameAbsenceEditorItem[]>([]);

  readonly editorPersons = signal<EditorPerson[]>([]);

  readonly scheduledAt = signal<Date | null>(null);

  readonly mainClub = signal<SmallClub>(environment.mainClub);
  readonly mainWonOnAwayGoals = signal<boolean | null>(null);
  readonly lineupTeamChips = signal<Chip[]>([]);

  readonly matchdayDetailsLoading = signal(true);
  readonly matchdayDetails = signal<MatchdayDetails | null>(null);

  readonly shouldHideGeneralDetails = signal(false);
  readonly isMatchdayTableVisible = signal(true);

  private readonly destroy$ = new Subject<void>();
  private readonly lastGamesAvailable = new BehaviorSubject<boolean>(false);
  
  private readonly starGameUpdate$ = new Subject<boolean>();
  private readonly attendGameUpdate$ = new Subject<boolean>(); 

  private readonly viewportScroller = inject(ViewportScroller);

  private readonly accountGameInformationService = inject(AccountGameInformationService);
  private readonly authService = inject(AuthService);
  private readonly clubResolver = inject(ClubResolver);
  private readonly gameService = inject(GameService);
  private readonly gameAbsenceService = inject(GameAbsenceService);
  private readonly gameResolver = inject(GameResolver);
  private readonly matchdayDetailsService = inject(MatchdayDetailsService);
  private readonly gameMinuteFormatter = inject(GameMinuteFormatter);
  private readonly modalService = inject(ModalService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly scoreFormatter = inject(ScoreFormatter);
  private readonly seasonGamesService = inject(SeasonGamesService);
  private readonly squadService = inject(SquadService);
  private readonly translationService = inject(TranslationService);
  private readonly toastService = inject(ToastService);

  constructor() {
    this.authService.authIdentity$.pipe(takeUntil(this.destroy$)).subscribe(identity => {
      if (identity === null || identity.role !== AccountRole.Manager) {
        this.isContextMenuVisible.set(false);
        this.gameContextMenuOptions.set([]);
      }
    });

    this.router.events
      .pipe(takeUntil(this.destroy$))
      .subscribe(value => {
        if (value instanceof NavigationEnd) {
          this.lastGamesAvailable.next(false);
          this.referee.set(null);
          this.editGameAbsencesMode.set(false);
          this.editGameAbsencesAvailable.set(false);
          this.editGameAbsencesCurrentValue.set([]);
          this.loadGameDetails();
        }
      });

    const routerScrollPosition$ = this.router.events.pipe(
      filter((event): event is Scroll => event instanceof Scroll),
      map((event: Scroll) => event.position || undefined),
      filter((value: [number, number] | undefined) => value !== undefined),
      takeUntil(this.destroy$),
    );

    const lastGamesAvailable$ = this.lastGamesAvailable.pipe(takeUntil(this.destroy$));

    combineLatest([
      routerScrollPosition$,
      lastGamesAvailable$,
    ]).pipe(takeUntil(this.destroy$)).subscribe(([routerScrollPositionValue, lastGamesAvailableValue]) => {
      if (lastGamesAvailableValue === false) {
        return;
      }

      setTimeout(() => {
        this.viewportScroller.scrollToPosition(routerScrollPositionValue);
      }, 0);
    });

    this.starGameUpdate$
      .pipe(
        debounceTime(400),
        switchMap(updatedValue => {
          const gameId = ensureNotNullish(this.game).id;
          if (updatedValue) {
            return this.gameService.star(gameId);
          } else {
            return this.gameService.unstar(gameId);
          }
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        error: (err) => console.error(`failed to update game star status`, err),
      });

    this.attendGameUpdate$
      .pipe(
        debounceTime(400),
        switchMap(updatedValue => {
          const gameId = ensureNotNullish(this.game).id;
          if (updatedValue) {
            return this.gameService.attend(gameId);
          } else {
            return this.gameService.unattend(gameId);
          }
        }),
        takeUntil(this.destroy$)
      )
      .subscribe({
        error: (err) => console.error(`failed to update game attend status`, err),
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  toggleGameAbsenceEditor() {
    this.editGameAbsencesMode.update(current => !current);
  }

  onGameResolved(game: DetailedGame): void {
    this.game = game;
    this.currentGameId.set(game.id);
    this.uiGame = convertToUiGame(game, { penalty: () => "(P)", ownGoal: () => "(OG)", score: (tuple) => this.scoreFormatter.format(tuple), minute: (minute) => this.gameMinuteFormatter.format(minute) });

    // context menu
    const topSectionItems: ContextMenuItem[] = [
      { 'id': GameComponent.KEY_GAME_EDIT, 'text': this.translationService.translate('menu.editGame'), iconDescriptor: { 'type': 'standard', 'content': 'pen' } },
    ];

    if (this.game.status === GameStatus.Scheduled && (new Date().getTime() - new Date(this.game.kickoff).getTime() > GameComponent.GAME_IMPORT_THRESHOLD_MILLISECONDS)) {
      topSectionItems.push(
        { 'id': GameComponent.KEY_GAME_IMPORT, 'text': this.translationService.translate('menu.importGame'), iconDescriptor: { 'type': 'standard', 'content': 'import' } },
      )
    }

    this.gameContextMenuOptions.set([
      { items: topSectionItems },
      { items: [
        { 'id': GameComponent.KEY_GAME_DELETE, 'text': this.translationService.translate('menu.deleteGame'), iconDescriptor: { 'type': 'standard', 'content': 'delete' }, isDanger: true },
      ] },
    ])
    this.isContextMenuVisible.set(true);

    this.editGameAbsencesAvailable.set([GameStatus.Ongoing, GameStatus.Postponed, GameStatus.Scheduled].includes(game.status));
    if (this.editGameAbsencesAvailable()) {
      this.squadService.activeSquad$.pipe(
        map(activeSquad => {
          return activeSquad.map(item => {
            return {
              id: item.id,
              avatar: item.avatar,
              displayName: getDisplayName(item.firstName, item.lastName),
            } satisfies EditorPerson;
          });
        }),
        takeUntil(this.destroy$),
      ).subscribe(activeSquad => this.editorPersons.set([...activeSquad]));

      this.squadService.fetch();
    }

    this.lineupTeamChips.set([
      { selected: true, value: 'main', displayText: this.mainClub().shortName, displayIcon: { type: 'club', content: this.mainClub().iconSmall!, containerClasses: ['width-1-25rem', 'mr-2', 'relative', 'top-1'] } },
      { selected: false, value: 'opponent', displayText: game.opponent.shortName, displayIcon: { type: 'club', content: game.opponent.iconSmall!, containerClasses: ['width-1-25rem', 'mr-2', 'relative', 'top-1'] } },
    ]);

    this.isMatchdayTabVisible.set([1, 2].includes(this.game.competition.id));
    this.isMatchdayTableVisible.set(this.game.competition.id !== 4 && !this.game.leg);

    // asynchronously fetch previous leg information
    if (isDefined(this.game.previousLeg)) {
      this.resolvePreviousLeg(this.game.previousLeg, this.game.season.id);
    } else {
      // if there is no previous leg to resolve we can finish loading now
      this.isLoading.set(false);
    }

    this.absentPlayers.set(game.absences ?? []);
    this.editGameAbsencesCurrentValue.set(this.absentPlayers().map(item => {
      return {
        id: item.id.toString(),
        person: {
          id: item.person.id,
          displayName: getDisplayName(item.person.firstName, item.person.lastName),
          avatar: item.person.avatar,
        },
        absenceReason: item.reason,
        absenceType: item.type,
      };
    }));

    if (game.report.referees && game.report.referees.length > 0) {
      this.referee.set(game.report.referees[0].person);
    }

    this.scheduledAt.set(isDefined(game.scheduled) ? new Date(game.scheduled) : null);

    // if it is an upcoming game, fetch the last games to display the record
    if (game.status === GameStatus.Scheduled) {
      this.clubResolver.getById(game.opponent.id, true).pipe(take(1)).subscribe({
        next: (clubResponse) => {
          if (clubResponse.lastGames) {
            const lastGamesWithOpponent = clubResponse.lastGames.map(item => ({ opponent: clubResponse.club, ...item }));
            this.lastGamesAgainstClub$.next(lastGamesWithOpponent);
            this.performanceTrendAgainstClub.set(lastGamesWithOpponent.slice(0, 5).reverse());

            setTimeout(() => this.lastGamesAvailable.next(true), 0);
          }
        },
        error: (error) => {
          console.warn(error);
        }
      })
    }

    setTimeout(() => {
      const game = this.game;
      if (game) {
        this.starChecked.set(this.accountGameInformationService.isStarred(game.id));
        this.attendChecked.set(this.accountGameInformationService.isAttended(game.id));
      }
    }, 150);
  }

  onClubSelected(club: SmallClub): void {
    navigateToClub(this.router, club);
  }

  onCompetitionSelected(competition: SmallCompetition) {
    navigateToCompetition(this.router, competition.parent ?? competition);
  }

  onAbsenceEditorUpdate(updatedItems: GameAbsenceEditorItem[]) {
    this.editGameAbsencesCurrentValue.set([...updatedItems]);
  }

  onGameContextMenuItemSelected(itemId: string) {
    if (!this.game) {
      return;
    }
    
    const gameId = this.game.id;
    const gameSeasonId = this.game.season.id;
    if (itemId === GameComponent.KEY_GAME_EDIT) {
      navigateToModifyGame(this.router, this.game.id)
    } else if (itemId === GameComponent.KEY_GAME_DELETE) {
      this.modalService.showDeleteModal({
        titleTextKey: 'action.deleteGame.question',
        contentTextKey: 'action.delete.consequence',
      }).pipe(
          filter(event => event.type === 'confirm'),
          switchMap(() => this.gameService.delete(gameId)),
          takeUntil(this.destroy$),
        ).subscribe({
          next: () => {
            this.toastService.addToast({ text: this.translationService.translate('gameDelete.success'), type: 'success' });

            // reload the games of the season to make sure the new game will be available
            this.seasonGamesService.fetchSeasonGames(gameSeasonId, true);

            navigateToSeasonGames(this.router, gameSeasonId);
          },
          error: err => {
            console.error(`failed to delete game with ID ${gameId}`, err);

            this.toastService.addToast({ text: `${this.translationService.translate('gameDelete.failure')}`, type: 'error' });
          }
        });
    } else if (itemId === GameComponent.KEY_GAME_IMPORT) {
      this.gameService.import(this.game.id).pipe(take(1)).subscribe(result => {
        if (result.success) {
          this.toastService.addToast({ text: this.translationService.translate('gameImport.success'), type: 'success' });

          // reload the games of the season to make sure the new game will be available
          this.seasonGamesService.fetchSeasonGames(gameSeasonId, true);
        } else {
          this.toastService.addToast({ text: `${this.translationService.translate('gameImport.failure')}: "${result.error}"`, type: 'error' }, 10_000);
        }
      });
    }
  }

  onRefereeSelected(person: Person) {
    this.onPersonSelected(person);
  }

  onGamePlayerSelected(player: UiGamePlayer) {
    this.onPersonSelected({ id: player.personId, firstName: player.firstName, lastName: player.lastName });
  }

  onPersonSelected(person: Person): void {
    navigateToPerson(this.router, person.id, getDisplayName(person.firstName, person.lastName));
  }

  onAttendToggle() {
    const toggledValue = !this.attendChecked();

    this.attendGameUpdate$.next(toggledValue);

    this.attendChecked.set(toggledValue);
  }

  onStarToggle() {
    const toggledValue = !this.starChecked();

    this.starGameUpdate$.next(toggledValue);

    this.starChecked.set(toggledValue);
  }

  onVenueSelected(): void {
    const venue = ensureNotNullish(this.game).venue;
    navigateToVenue(this.router, venue.id, venue.branding);
  }

  onTabSelected(tabId: string) {
    replaceHash(tabId);

    if (tabId === 'matchday') {
      this.matchdayDetailsLoading.set(true);
      this.shouldHideGeneralDetails.set(true);
      this.matchdayDetailsService.getForGame(this.game!.id).pipe(takeUntil(this.destroy$)).subscribe({
        next: details => {
          this.matchdayDetails.set({
            ...details,
            competitionRound: this.game!.round,
          });
          this.matchdayDetailsLoading.set(false);
        },
        error: error => {
          console.error(error);
          this.matchdayDetails.set(null);
          this.toastService.addToast({ type: 'error', text: this.translationService.translate(`matchdayDetails.failedToLoad`) });
          this.matchdayDetailsLoading.set(false);
        }
      })
    } else {
      this.shouldHideGeneralDetails.set(false);
    }
  }

  getHomeTeam(): SmallClub {
    return this.game!.isHomeGame ? this.mainClub() : this.game!.opponent;
  }

  getAwayTeam(): SmallClub {
    return this.game!.isHomeGame ? this.game!.opponent : this.mainClub();
  }

  getGameStatus(): string {
    return this.translationService.translate(`gameStatus.${this.game!.status.toLocaleLowerCase()}`);
  }

  showGameStatus(): boolean {
    return this.game!.status !== GameStatus.Finished || isToday(new Date(this.game!.kickoff));
  }

  getHomeScoringBoard(): UiScoreBoardItem[] {
    return this.game!.isHomeGame ? this.uiGame!.scoreBoard.main : this.uiGame!.scoreBoard.opponent;
  }

  getAwayScoringBoard(): UiScoreBoardItem[] {
    return this.game!.isHomeGame ? this.uiGame!.scoreBoard.opponent : this.uiGame!.scoreBoard.main;
  }

  getMainLineup() {
    return this.uiGame.lineup.main;
  }

  getOpponentLineup() {
    return this.uiGame.lineup.opponent;
  }

  getCompetitionName(): string {
    const parts: string[] = [];

    // competition name
    if (isDefined(this.game!.competition.parent)) {
      parts.push(this.game!.competition.parent.shortName);
    }

    const competitionShortName = processTranslationPlaceholders(this.game!.competition.shortName, this.translationService);
    parts.push(competitionShortName);

    // competition stage
    let stage = this.game!.stage;
    if (isDefined(stage)) {
      parts.push(processTranslationPlaceholders(stage, this.translationService));
    }

    // competition round
    const needsTranslation = isNaN(Number(this.game!.round));
    const competitionRound = needsTranslation ? [`{`, API_FIELD_TRANSLATION_PREFIX, 'competitionRound.', this.game!.round, `}`].join('') : this.game!.round;
    const round = processTranslationPlaceholders(competitionRound, this.translationService);
    parts.push(`${isNaN(Number(round)) ? '' : this.translationService.translate('competitionRound.round')}\u00a0${round}`);

    return parts.join(' · ');
  }

  getLegInformation(): string | null {
    const leg = this.game!.leg;
    if (isNotDefined(leg)) {
      return null;
    }

    const parts: string[] = [];

    parts.push(this.translationService.translate(`game.leg.${this.game!.leg}`));

    const previousLegValue = this.previousLeg();
    if (isDefined(previousLegValue) && previousLegValue.status === GameStatus.Finished) {
      parts.push(this.translationService.translate(`game.aggregate`));
    }

    return parts.join(' · ');
  }

  getVictoryGameText(): string | null {
    if (isNotDefined(this.game?.victoryGameText)) {
      return null;
    }

    return this.translationService.translate(this.game.victoryGameText, { main: this.mainClub().shortName, titleCount: { ordinalValue: this.game.titleCount as number } });
  }

  getAwayGoalsText(): string | null {
    if (this.mainWonOnAwayGoals === null) {
      return null;
    }

    return this.translationService.translate('game.decidedByAwayGoals', { club: this.mainWonOnAwayGoals() ? this.mainClub.name : this.game!.opponent.name })
  }

  showGameDetails(): boolean {
    return this.game?.status === GameStatus.Finished;
  }

  hasExtendedPlay(): boolean {
    return isDefined(this.game!.afterExtraTime) || isDefined(this.game!.penaltyShootOut);
  }

  getGameScoreBeforePso(): string {
    return this.getResult(getGameResult(this.game!, false));
  }

  getGameScoreAfterPso(): string {
    return this.getResult(getGameResult(this.game!, true));
  }

  getExtendedPlayText(): string {
    if (isDefined(this.game!.penaltyShootOut)) {
      return this.translationService.translate(`gameResult.pso`, { 'score': this.getGameScoreAfterPso() });
    }

    return this.translationService.translate('gameResult.aet');
  }

  getAggregateScoreTuple(): ScoreTuple | null {
    const previousLegValue = this.previousLeg();
    if (isNotDefined(previousLegValue)) {
      return null;
    }

    const gameScore = getGameResult(this.game!, false);
    const previousLegScore = getGameResult(previousLegValue);

    if (gameScore === null || previousLegScore === null) {
      return null;
    }

    const isHomeGame = this.game!.isHomeGame;

    const aggregateMain = isHomeGame ? gameScore[0] + previousLegScore[1] : gameScore[1] + previousLegScore[0];
    const aggregateOpponent = isHomeGame ? gameScore[1] + previousLegScore[0] : gameScore[0] + previousLegScore[1];

    let additionalMain = 0;
    let additionalOpponent = 0;

    if (aggregateMain === aggregateOpponent) {
      // see if there was a PSO in this game
      const gameScoreWithPotentialPso = ensureNotNullish(getGameResult(this.game!));
      const potentialPsoDifferential = isHomeGame ? (gameScoreWithPotentialPso[0] - gameScoreWithPotentialPso[1]) : (gameScoreWithPotentialPso[1] - gameScoreWithPotentialPso[0]);

      if (isDefined(this.game!.penaltyShootOut) && potentialPsoDifferential !== 0) {
        if (potentialPsoDifferential > 0) {
          additionalMain += .5;
        } else {
          additionalOpponent += .5;
        }
      } else {
        const awayGoalsMain = this.game!.isHomeGame ? previousLegScore[1] : gameScore[0];
        const awayGoalsOpponent = this.game!.isHomeGame ? gameScore[1] : previousLegScore[0];

        // check for away goals win
        if (awayGoalsMain > awayGoalsOpponent) {
          this.mainWonOnAwayGoals.set(true);
          additionalMain += .5;
        } else if (awayGoalsOpponent > awayGoalsMain) {
          this.mainWonOnAwayGoals.set(false);
          additionalOpponent += .5;
        }
      }
    }

    return [aggregateMain + additionalMain, aggregateOpponent + additionalOpponent];
  }

  getAggregateScore(): string | null {
    // only show the aggregate score box if the first leg is already finished
    if (this.previousLeg()?.status !== GameStatus.Finished) {
      return null;
    }

    const aggregateScore = this.getAggregateScoreTuple();
    if (aggregateScore === null) {
      return null;
    }

    const effectiveAggregateScore: [number, number] = this.game!.isHomeGame ? [Math.floor(aggregateScore[0]), Math.floor(aggregateScore[1])] : [Math.floor(aggregateScore[1]), Math.floor(aggregateScore[0])];
    return this.scoreFormatter.format(effectiveAggregateScore);
  }

  private getResult(score: ScoreTuple | null): string {    
    return this.scoreFormatter.format(score);
  }

  getGameResultTendencyClass(): string {
    return this.getResultTendencyClass(this.game!.resultTendency);
  }

  getDynamicContainerClasses(): string[] {
    const classes = [];

    if (this.game!.titleWinningGame === true) {
      classes.push('border-1 border-gold border-solid');
    }

    return classes;
  }

  getUpcomingText(): string {
    const daysUntil = getNumberOfDaysBetween(new Date(this.game!.kickoff), new Date());
    
    if (daysUntil === 0) {
      return this.translationService.translate(`date.today`);
    } else if (daysUntil === 1) {
      return this.translationService.translate(`date.tomorrow`);
    } else {
      return this.translationService.translate(`date.inDays`, { days: daysUntil });
    }
  }

  getAggregateResultTendencyClass(): string | null {
    const aggregateScore = this.getAggregateScoreTuple();
    if (aggregateScore === null) {
      return null;
    }

    const aggregateTendency: Tendency = aggregateScore[0] > aggregateScore[1] ? 'w' : aggregateScore[1] > aggregateScore[0] ? 'l' : 'd';
    return this.getResultTendencyClass(aggregateTendency);
  }

  shouldShowLastGames(): boolean {
    return this.game?.status === GameStatus.Scheduled;
  }

  private getResultTendencyClass(tendency: Tendency): string {
    return `result-tendency-${tendency}`;
  }

  triggerNavigateToGame(game: BasicGame) {
    navigateToGameWithoutDetails(this.router, game.id, game.season.id);
  }

  saveGameAbsences() {
    const currentValue = this.editGameAbsencesCurrentValue();
    const potentialAbsences: PotentialGameAbsence[] = [];

    for (const currentItem of currentValue) {
      if (isNotDefined(currentItem.person) || isNotDefined(currentItem.absenceReason)) {
        this.toastService.addToast({ type: 'error', text: this.translationService.translate('editGameAbsences.missingField') });
        return;
      }

      const person = ensureNotNullish(currentItem.person);
      const nameParts = person.displayName.split(" ");

      potentialAbsences.push({
        person: {
          id: person.id,
          lastName: nameParts[nameParts.length - 1],
          firstName: nameParts.length > 0 ? nameParts.slice(0, nameParts.length - 1).join(' ') : undefined,
          avatar: person.avatar,
        },
        type: currentItem.absenceType,
        reason: currentItem.absenceReason as GameAbsenceReason,
      })
    }

    // optimistally update the UI already but store the current state in case the request fails
    const currentUiAbsentPlayers = this.absentPlayers();

    this.absentPlayers.set([...potentialAbsences].map((item, idx) => ({ ...item, id: idx })));

    this.gameAbsenceService.storeAbsencesForGame(ensureNotNullish(this.game).id, potentialAbsences).pipe(
      takeUntil(this.destroy$),
    ).subscribe({
      next: () => {
        this.editGameAbsencesCurrentValue.set([]);
        this.editGameAbsencesMode.set(false);
        this.toastService.addToast({ type: 'success', text: this.translationService.translate('editGameAbsences.success') });
      },
      error: err => {
        console.error(err);
        this.toastService.addToast({ type: 'error', text: this.translationService.translate('editGameAbsences.error') });

        this.absentPlayers.set([...currentUiAbsentPlayers]);
      }
    })
  }

  private loadGameDetails() {
    // TODO implement view port scroller to restore router scroll position

    const currentNav = this.router.getCurrentNavigation();

    const selectedTab = currentNav?.extractedUrl?.fragment ?? 'events';
    this.activeTab.set(selectedTab);

    const game = currentNav?.extras?.state?.['game'];
    if (isDefined(game)) {
      this.onGameResolved(game);
    } else {
      // no game passed in state (can happen if the user copied the link), we must resolve the game manually
      const seasonId: string | undefined = currentNav?.extras?.state?.['seasonId'] ?? undefined;

      const gameId: GameId = parseUrlSlug(ensureNotNullish(this.route.snapshot.paramMap.get(PATH_PARAM_GAME_ID)));
      if (isDefined(gameId)) {
        this.resolveGame(Number(gameId), seasonId !== undefined ? Number(seasonId) : undefined);
      } else {
        // TODO show error content
        this.isLoading.set(false);
        console.error(`Could not resolve game ID`);
      }
    }
  }

  private resolveGame(gameId: GameId, seasonId?: SeasonId) {
    this.gameResolver.getById(gameId, seasonId).pipe(take(1)).subscribe({
      next: game => {
        this.onGameResolved(game);
      },
      error: err => {
        // TODO show error
        this.isLoading.set(false);
        console.error(`Could not resolve game`, err);
      }
    });
  }

  private resolvePreviousLeg(previousLeg: number, seasonId: number) {
    this.gameResolver.getById(previousLeg, seasonId).pipe(take(1)).subscribe({
          next: game => {
            this.previousLeg.set(game);
            this.isLoading.set(false);
          },
          error: err => {
            console.error(`Could not resolve previous leg`, err);
            this.isLoading.set(false);
          }
        });
  }

}