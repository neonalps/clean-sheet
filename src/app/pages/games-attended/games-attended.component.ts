import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { I18nPipe } from '@src/app/module/i18n/i18n.pipe';
import { GameRecordSummaryComponent } from '@src/app/component/game-record-summary/game-record-summary.component';
import { RecordSummary } from '@src/app/model/game';
import { GameRecordService } from '@src/app/module/game-record/service';
import { Subject, takeUntil } from 'rxjs';

@Component({
  selector: 'app-games-attended',
  imports: [I18nPipe, GameRecordSummaryComponent],
  templateUrl: './games-attended.component.html'
})
export class GamesAttendedComponent implements OnInit, OnDestroy {

  private readonly gameRecordService = inject(GameRecordService);

  readonly isLoading = signal(false);

  readonly recordSummary = signal<RecordSummary>({
    win: 0,
    draw: 0,
    loss: 0,
    gameCount: 0,
    avgPointsFixed: '0',
  });

  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.loadData();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadData() {
    if (this.isLoading()) {
      console.warn(`Game record is already loading`);
      return;
    }

    this.isLoading.set(true);
    
    this.gameRecordService.getRecordSummary().pipe(
      takeUntil(this.destroy$),
    ).subscribe({
      next: summary => {
        console.log('got summary', summary);
        this.recordSummary.set(summary);
        this.isLoading.set(false);
      },
      error: err => {
        console.error(err);
        this.isLoading.set(false);
      }
    });
  }

}
