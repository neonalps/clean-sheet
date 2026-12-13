import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { GameStatus, RecordSummary } from "@src/app/model/game";
import { convertDtoToQueryString } from "@src/app/util/router";
import { environment } from "@src/environments/environment";
import { Observable } from "rxjs";

export interface GetGameRecordRequest {
    competitionId?: string;
    opponentId?: string;
    seasonId?: string;
    tendency?: string;
    status?: GameStatus;
    isHomeGame?: boolean;
    isNeutralGround?: boolean;
    hasAccountAttended?: boolean;
    hasAccountStarred?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class GameRecordService {

    private readonly http = inject(HttpClient);

    getGameRecord(request: GetGameRecordRequest): Observable<RecordSummary> {
        const query = Object.keys(request).length > 0 ? `?${convertDtoToQueryString(request as Record<string, unknown>)}` : '';
        return this.http.get<RecordSummary>(`${environment.apiBaseUrl}/v1/game-record${query}`);
      }
}