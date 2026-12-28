import type { BonusChoice } from './fixture.model';

export function bonusLabel(choice: BonusChoice, fixture: {homeTeam:{name:string}; awayTeam:{name:string}}): string {
  const team = choice.side === 'home' ? fixture.homeTeam : fixture.awayTeam;
  const goals = choice.threshold === 1 ? 'goal' : 'goals';
  switch (choice.kind) {
    case 'half_at_least': return choice.threshold + '+ goals in the ' + choice.half + ' half';
    case 'half_at_most': return 'At most ' + choice.threshold + ' ' + goals + ' in the ' + choice.half + ' half';
    case 'half_goalless': return 'No goals in the ' + choice.half + ' half';
    case 'more_goals_in_half': return 'More goals in the ' + choice.half + ' half';
    case 'both_halves_score': return 'Goals in both halves';
    case 'team_scores_both_halves': return team.name + ' score in both halves';
    case 'halftime_draw': return 'Draw at halftime';
    case 'halftime_lead': return team.name + ' lead at halftime';
    case 'total_at_least': return choice.threshold + '+ total goals';
    case 'total_at_most': return 'At most ' + choice.threshold + ' total ' + goals;
    case 'total_exact': return 'Exactly ' + choice.threshold + ' total ' + goals;
    case 'team_at_least': return team.name + ' score ' + choice.threshold + '+';
    case 'team_at_most': return team.name + ' score at most ' + choice.threshold;
    case 'clean_sheet': return team.name + ' clean sheet';
    case 'both_score': return 'Both teams score';
    case 'one_or_both_fail': return 'At least one team fails to score';
    case 'win_by_at_least': return team.name + ' win by ' + choice.threshold + '+';
  }
}
