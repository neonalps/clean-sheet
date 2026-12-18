import { SelectOption } from "@src/app/component/select/option";
import { GameListFilterItem, GameListFilterType } from "./service";
import { TranslationService } from "@src/app/module/i18n/translation.service";
import { GetGamesRequest } from "../game/service";
import { ensureNotNullish } from "@src/app/util/common";
import { BasicCompetition } from "@src/app/model/competition";

export function getGameListFilterTypeOptions(translationService: TranslationService): SelectOption[] {
  return [
    { id: GameListFilterType.HomeGame, name: translationService.translate(`filter.homeGame`) },
    { id: GameListFilterType.AwayGame, name: translationService.translate(`filter.awayGame`) },
    { id: GameListFilterType.Competition, name: translationService.translate(`filter.competition`) },
    { id: GameListFilterType.Season, name: translationService.translate(`filter.season`) },
    { id: GameListFilterType.Tendency, name: translationService.translate(`filter.tendency`) },
    { id: GameListFilterType.DomesticGame, name: translationService.translate(`filter.domesticGame`) },
    { id: GameListFilterType.InternationalGame, name: translationService.translate(`filter.internationalGame`) },
    { id: GameListFilterType.ComeFromBehindWin, name: translationService.translate(`filter.comeFromBehindWin`) },
    { id: GameListFilterType.WinInInjuryTime, name: translationService.translate(`filter.winInInjuryTime`) },
    { id: GameListFilterType.LossAfterLead, name: translationService.translate(`filter.lossAfterLead`) },
    { id: GameListFilterType.LossInInjuryTime, name: translationService.translate(`filter.lossInInjuryTime`) },
    { id: GameListFilterType.AccountAttended, name: translationService.translate(`filter.accountAttended`) },
    { id: GameListFilterType.AccountStarred, name: translationService.translate(`filter.accountStarred`) },
  ]
}

export function getPlayerStatsFilterTypeOptions(translationService: TranslationService): SelectOption[] {
  return [
    { id: GameListFilterType.Season, name: translationService.translate(`filter.season`) },
    { id: GameListFilterType.Competition, name: translationService.translate(`filter.competition`) },
    { id: GameListFilterType.HomeGame, name: translationService.translate(`filter.homeGame`) },
    { id: GameListFilterType.AwayGame, name: translationService.translate(`filter.awayGame`) },
    { id: GameListFilterType.DomesticGame, name: translationService.translate(`filter.domesticGame`) },
    { id: GameListFilterType.InternationalGame, name: translationService.translate(`filter.internationalGame`) },
  ]
}

export function convertGameFiltersToGamesRequestParams(filters: GameListFilterItem[], competitions: BasicCompetition[]): Partial<GetGamesRequest> {
  const requestPartial: Partial<GetGamesRequest> = {};

  for (const filter of filters) {
    const filterType = filter.type;

    switch (filterType) {
      case GameListFilterType.HomeGame:
        requestPartial.isHomeGame = true;
        break;
      case GameListFilterType.AwayGame:
        requestPartial.isHomeGame = false;
        break;
      case GameListFilterType.Competition:
        requestPartial.competitionId = (ensureNotNullish(filter.value) as string[]).join(',');
        break;
      case GameListFilterType.Season:
        requestPartial.seasonId = (ensureNotNullish(filter.value) as string[]).join(',');
        break;
      case GameListFilterType.Tendency:
        requestPartial.tendency = (ensureNotNullish(filter.value) as string[]).join(',');
        break;
      case GameListFilterType.DomesticGame:
        requestPartial.competitionId = (competitions.filter(item => item.isDomestic).map(item => `${item.id}`)).join(',');
        break;
      case GameListFilterType.InternationalGame:
        requestPartial.competitionId = (competitions.filter(item => !item.isDomestic).map(item => `${item.id}`)).join(',');
        break;
      case GameListFilterType.AccountAttended:
        requestPartial.hasAccountAttended = ensureNotNullish(filter.value) as boolean;
        break;
      case GameListFilterType.AccountStarred:
        requestPartial.hasAccountStarred = ensureNotNullish(filter.value) as boolean;
        break;
      // TODO add others and assertUnreachable
    }
  }

  return requestPartial;
}

export function hasNonEmptyFilters(filters: GameListFilterItem[]): boolean {
  return filters.some(item => item.type !== null);
}