import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { RecordSummary } from "@src/app/model/game";
import { environment } from "@src/environments/environment";
import { Observable } from "rxjs";

@Injectable({
  providedIn: 'root'
})
export class GameRecordService {

    private readonly http = inject(HttpClient);

    getRecordSummary(): Observable<RecordSummary> {
        return this.http.get<RecordSummary>(`${environment.apiBaseUrl}/v1/game-record`);   
    }

}