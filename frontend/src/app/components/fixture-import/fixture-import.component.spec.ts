import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { of } from 'rxjs';
import { TeamService } from '../../services/team.service';
import { FixtureImportComponent } from './fixture-import.component';

describe('Fixture import competition selection', () => {
  it('keeps the displayed league, gameweek mode and search aligned after options load', async () => {
    TestBed.configureTestingModule({
      imports: [FixtureImportComponent, HttpClientTestingModule, RouterTestingModule],
      providers: [{provide: TeamService, useValue: {getAllTeams: () => of({data: []})}}]
    });
    const fixture = TestBed.createComponent(FixtureImportComponent);
    const http = TestBed.inject(HttpTestingController);
    const render = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await render();
    http.expectOne(req => req.url.endsWith('/fixture-import/options')).flush({
      competitions: [{ code: 'BSA', name: 'Brazil' }, { code: 'PL', name: 'Premier League' }],
      gameweeks: [18]
    });
    await render();
    const league: HTMLSelectElement = fixture.nativeElement.querySelector('[name=competition]');
    const week = (): HTMLSelectElement => fixture.nativeElement.querySelector('[name=target]');
    expect(league.value).toBe('PL');
    expect(league.options.length).toBe(2);
    expect(week().disabled).toBeTrue();
    expect(week().selectedOptions[0].text).toContain('Automatic');
    fixture.componentInstance.search();
    http.expectOne(req => req.params.get('competition') === 'PL' && !req.params.has('gameweek')).flush({data: []});

    league.value = 'BSA';
    league.dispatchEvent(new Event('change'));
    await render();
    expect(week().disabled).toBeFalse();
    week().selectedIndex = 1;
    week().dispatchEvent(new Event('change'));
    await render();
    fixture.componentInstance.search();
    http.expectOne(req => req.params.get('competition') === 'BSA' && req.params.get('gameweek') === '18').flush({data: []});

    league.value = 'PL';
    league.dispatchEvent(new Event('change'));
    await render();
    expect(week().selectedOptions[0].text).toContain('Automatic');
    expect(week().disabled).toBeTrue();
    fixture.componentInstance.search();
    http.expectOne(req => req.params.get('competition') === 'PL' && !req.params.has('gameweek')).flush({data: []});
    http.verify();
  });
});
