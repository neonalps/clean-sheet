import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ModalComponent } from '@src/app/component/modal/modal.component';
import { ButtonComponent } from '@src/app/component/button/button.component';
import { I18nPipe } from '@src/app/module/i18n/i18n.pipe';
import { ModalService } from '@src/app/module/modal/service';
import { combineLatest, map, Subject, takeUntil } from 'rxjs';
import { FilterItemComponent } from "@src/app/component/filter/filter-item/filter-item.component";
import { GameListFilterItem, GameListFilterType, GenericFilterItem } from '@src/app/module/filter/service';
import { OptionId, SelectOption } from '@src/app/component/select/option';
import { TranslationService } from '@src/app/module/i18n/translation.service';
import { MultiSelectComponent } from "@src/app/component/select-multi/select-multi.component";
import { CompetitionService } from '@src/app/module/competition/service';
import { ensureNotNullish, isEmptyObject, processTranslationPlaceholders } from '@src/app/util/common';
import { ChipGroupComponent, ChipGroupInput } from "@src/app/component/chip-group/chip-group.component";
import { OmitStrict } from '@src/app/util/types';
import { SeasonService } from '@src/app/module/season/service';
import { environment } from '@src/environments/environment';

export type FilterGameListPayload = {
  availableFilterTypeOptions: SelectOption[];
  gameListFilterItems: GameListFilterItem[];
  showCurrentLeagueSeasonQuickFilter?: boolean;
}

@Component({
  selector: 'app-modal-game-list-filter',
  imports: [ModalComponent, ButtonComponent, I18nPipe, FilterItemComponent, MultiSelectComponent, ChipGroupComponent],
  templateUrl: './modal-game-list-filter.component.html'
})
export class ModalGameListFilterComponent implements OnInit, OnDestroy {

  private readonly competitionService = inject(CompetitionService);
  private readonly modalService = inject(ModalService);
  private readonly seasonService = inject(SeasonService);
  private readonly translationService = inject(TranslationService);

  readonly currentFilterTypeOptions = signal<SelectOption[]>([]);
  readonly currentFilterItems = signal<GameListFilterItem[]>([]);

  readonly quickFilterVisible = signal(false);
  readonly quickFilterChipGroup = signal<ChipGroupInput | null>(null);
  readonly quickFilterItems = signal<GameListFilterItem[]>([]);

  readonly competitionOptions = signal<SelectOption[]>([]);
  readonly seasonOptions = signal<SelectOption[]>([]);
  readonly tendencyOptions = signal<SelectOption[]>([
    {
      id: 'w',
      name: this.translationService.translate('tendency.win'),
    },
    {
      id: 'd',
      name: this.translationService.translate('tendency.draw'),
    },
    {
      id: 'l',
      name: this.translationService.translate('tendency.loss'),
    }
  ]);
  readonly selectedCompetitions = signal<OptionId[]>([]);
  readonly selectedSeasons = signal<OptionId[]>([]);
  readonly selectedTendencies = signal<OptionId[]>([]);
  readonly accountAttendedValue = signal(true);
  readonly accountStarredValue = signal(true);
  
  readonly accountAttendedChipGroupInput = computed<ChipGroupInput>(() => {
    const value = this.accountAttendedValue();
    return {
      mode: 'single',
      chips: [{
        value: true,
        displayText: this.translationService.translate('toggle.yes'),
        selected: value,
      }, {
        value: false,
        displayText: this.translationService.translate('toggle.no'),
        selected: !value,
      }],
      dynamicClassNamesChip: ['text-xs'],
    }
  });

  readonly accountStarredChipGroupInput = computed<ChipGroupInput>(() => {
    const value = this.accountStarredValue();
    return {
      mode: 'single',
      chips: [{
        value: true,
        displayText: this.translationService.translate('toggle.yes'),
        selected: value,
      }, {
        value: false,
        displayText: this.translationService.translate('toggle.no'),
        selected: !value,
      }],
      dynamicClassNamesChip: ['text-xs'],
    }
  });

  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.modalService.filterGameListPayload$
      .pipe(takeUntil(this.destroy$))
      .subscribe(payload => {
        this.currentFilterTypeOptions.set(payload.availableFilterTypeOptions);

        const items = structuredClone(payload.gameListFilterItems);
        this.currentFilterItems.set(items.length > 0 ? items : [this.createEmptyGameListFilterItem()]);

        const competitionFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Competition);
        if (competitionFilterItem) {
          this.selectedCompetitions.set([...(competitionFilterItem.value as OptionId[])]);
        }
        
        const seasonFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Season);
        if (seasonFilterItem) {
          this.selectedSeasons.set([...(seasonFilterItem.value as OptionId[])]);
        }

        const tendencyFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Tendency);
        if (tendencyFilterItem) {
          this.selectedTendencies.set([...(tendencyFilterItem.value as OptionId[])]);
        }

        const accountAttendedFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.AccountAttended);
        if (accountAttendedFilterItem) {
          this.accountAttendedValue.set(ensureNotNullish(accountAttendedFilterItem.value) as boolean);
        }

        const accountStarredFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.AccountStarred);
        if (accountStarredFilterItem) {
          this.accountStarredValue.set(ensureNotNullish(accountStarredFilterItem.value) as boolean);
        }

        this.quickFilterVisible.set(payload.showCurrentLeagueSeasonQuickFilter === true);
      });

    const competition$ = this.competitionService.getOrderedTopLevelCompetitionsFromCache().pipe(
      map(competitions => {
        return competitions.map(item => ({
          id: item.id,
          name: processTranslationPlaceholders(item.shortName, this.translationService),
          icon: item.iconSmall ? { type: 'competition', content: item.iconSmall } : undefined,
        } satisfies SelectOption));
      }),
    );

    const seasons$ = this.seasonService.getOrderedSeasonsFromCache().pipe(
      map(seasons => {
        return seasons.map(item => ({
          id: item.id,
          name: item.name,
        } satisfies SelectOption));
      }),
    );

    combineLatest([
      competition$,
      seasons$,
    ]).pipe(
      takeUntil(this.destroy$),
    ).subscribe({
      next: ([competitionOptions, seasonOptions]) => {
        this.competitionOptions.set(competitionOptions);
        this.seasonOptions.set(seasonOptions);

        const bundesligaCompetition = competitionOptions.find(item => item.id === environment.domesticLeagueId);
        const currentSeason = seasonOptions.length > 0 ? seasonOptions[0] : null;

        // set quick filter to current Bundesliga season
        if (bundesligaCompetition && currentSeason) {
          this.quickFilterChipGroup.set({
            mode: 'single',
            chips: [
              {
                selected: false,
                displayIcon: bundesligaCompetition.icon ? { ...bundesligaCompetition.icon, 'containerClasses': ['width-xs', 'relative', 'top-neg-1'] } : undefined,
                displayText: `${bundesligaCompetition.name} ${currentSeason.name}`,
                value: 'not-used',
                colorMode: {
                  bgColorSelected: 'bg-color-dark-grey-darker',
                  textColorSelected: 'text-light',
                  bgColorHover: 'hover:bg-color-dark-grey-darker',
                }
              }
            ],
          });

          this.quickFilterItems.set([
            { id: crypto.randomUUID(), type: GameListFilterType.Competition, value: [bundesligaCompetition.id] },
            { id: crypto.randomUUID(), type: GameListFilterType.Season, value: [currentSeason.id] },
          ]);
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onQuickFilterSelected(): void {
    this.modalService.onConfirm({
      gameListFilterItems: this.quickFilterItems(),
    } satisfies OmitStrict<FilterGameListPayload, 'availableFilterTypeOptions'>)
  }

  isFilterItemRemovable(item: GameListFilterItem): boolean {
    return item.type !== null;
  }

  addItem(): void {
    this.currentFilterItems.update(current => [...current, this.createEmptyGameListFilterItem()]);
  }

  onCompetitionSelectionChanged(selectedCompetitionIds: OptionId[]) {
    this.selectedCompetitions.set(selectedCompetitionIds);

    const competitionFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Competition);
    if (!competitionFilterItem) {
      return;
    }

    this.onFilterItemChange({
      ...competitionFilterItem,
      value: ensureNotNullish(this.selectedCompetitions()),
    });
  }

  onSeasonSelectionChanged(selectedSeasonIds: OptionId[]) {
    this.selectedSeasons.set(selectedSeasonIds);

    const seasonFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Season);
    if (!seasonFilterItem) {
      return;
    }

    this.onFilterItemChange({
      ...seasonFilterItem,
      value: ensureNotNullish(this.selectedSeasons()),
    });
  }

  onTendencySelectionChanged(selectedTendencies: OptionId[]) {
    this.selectedTendencies.set(selectedTendencies);

    const tendencyFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.Tendency);
    if (!tendencyFilterItem) {
      return;
    }

    this.onFilterItemChange({
      ...tendencyFilterItem,
      value: ensureNotNullish(this.selectedTendencies()),
    });
  }

  onAccountAttendedChanged(value: string | number | boolean): void {
    if (typeof value !== 'boolean') {
      throw new Error(`Expected boolean, but receivied ${typeof value}`);
    }
    this.accountAttendedValue.set(value);

    const accountAttendedFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.AccountAttended);
    if (!accountAttendedFilterItem) {
      return;
    }

    this.onFilterItemChange({
      ...accountAttendedFilterItem,
      value,
    });
  }

  onAccountStarredChanged(value: string | number | boolean): void {
    if (typeof value !== 'boolean') {
      throw new Error(`Expected boolean, but receivied ${typeof value}`);
    }
    this.accountStarredValue.set(value);

    const accountStarredFilterItem = this.currentFilterItems().find(item => item.type === GameListFilterType.AccountStarred);
    if (!accountStarredFilterItem) {
      return;
    }

    this.onFilterItemChange({
      ...accountStarredFilterItem,
      value,
    });
  }

  onFilterItemChange(filterItem: GenericFilterItem): void {
    const current = this.currentFilterItems();
    const idxToUpdate = current.findIndex(item => item.id === filterItem.id);
    if (idxToUpdate < 0) {
      return;
    }

    const consolidatedFilterItem = this.consolidateFilterItem(filterItem);

    this.currentFilterItems.update(items => {
      const copy = [...items];
      copy[idxToUpdate] = consolidatedFilterItem as GameListFilterItem;
      return copy;
    });
  }

  onFilterItemRemove(filterItem: GenericFilterItem): void {
    const current = this.currentFilterItems();
    const idxToRemove = current.findIndex(item => item.id === filterItem.id);
    if (idxToRemove < 0) {
      return;
    }

    current.splice(idxToRemove, 1);

    if (current.length === 0) {
      current.push(this.createEmptyGameListFilterItem());
    }

    this.currentFilterItems.set(current);
  }

  onCancel() {
    this.modalService.onCancel();
  }

  onConfirm() {
    this.modalService.onConfirm({
      gameListFilterItems: structuredClone(this.currentFilterItems()),
    } satisfies OmitStrict<FilterGameListPayload, 'availableFilterTypeOptions'>);
  }

  private createEmptyGameListFilterItem(): GameListFilterItem {
    return {
      id: crypto.randomUUID(),
      type: null,
    };
  }

  private consolidateFilterItem(filterItem: GenericFilterItem): GenericFilterItem {
    const type = filterItem.type;

    if ((type === GameListFilterType.AccountAttended || GameListFilterType.AccountStarred) 
      && typeof filterItem.value === 'object'
      && filterItem.value !== null
      && isEmptyObject(filterItem.value)
    ) {
      return {
        ...filterItem,
        value: true,    // default to true
      }
    } else {
      return filterItem;
    }
  }

}
