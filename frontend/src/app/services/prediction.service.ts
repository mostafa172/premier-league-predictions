import type { PredictionRequest } from '../models/prediction.model';
import { StandingsResponse } from '../models/standings.model';
/* filepath: frontend/src/app/services/prediction.service.ts */
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from 'src/environments/environment';

@Injectable({
  providedIn: 'root'
})
export class PredictionService {
  private readonly API_URL = environment.apiUrl;

  constructor(
    private http: HttpClient,
    private authService: AuthService
  ) {}

  private getHeaders(): HttpHeaders {
    const token = this.authService.getToken();
    return new HttpHeaders({
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    });
  }

  profile() {
    return this.http.get<{data: import('../components/profile/stats').Profile}>(this.API_URL + '/predictions/profile',
      { headers: this.getHeaders() });
  }

  getSpecials() {
    return this.http.get<any>(this.API_URL + '/predictions/specials', { headers: this.getHeaders() });
  }

  saveWeek(gameweek: number, changes: unknown[]) {
    return this.http.put<any>(this.API_URL + '/predictions/specials/' + gameweek,
      { changes }, { headers: this.getHeaders() });
  }

  createPrediction(prediction: PredictionRequest): Observable<any> {
    return this.http.post<any>(
      `${this.API_URL}/predictions`,
      prediction,
      { headers: this.getHeaders() }
    );
  }

  updatePrediction(
    predictionId: number, homeScore: number, awayScore: number, isDouble: boolean,
    bonus: Pick<PredictionRequest, 'bonusPick' | 'bonusPublishedAt'> = {}
  ): Observable<any> {
    return this.http.put<any>(
      `${this.API_URL}/predictions/${predictionId}`,
      { homeScore, awayScore, isDouble, ...bonus },
      { headers: this.getHeaders() }
    );
  }

  // Get predictions for a specific gameweek
  getPredictionsByGameweek(gameweek: number): Observable<any> {
    return this.http.get<any>(
      `${this.API_URL}/predictions/gameweek/${gameweek}`,
      { headers: this.getHeaders() }
    );
  }

  // Get USER'S predictions for a specific gameweek
  getUserPredictionsByGameweek(gameweek: number): Observable<any> {
    return this.http.get<any>(
      `${this.API_URL}/predictions/user/gameweek/${gameweek}`,
      { headers: this.getHeaders() }
    );
  }

  // Get user's total points for a specific gameweek
  getUserGameweekTotal(gameweek: number): Observable<any> {
    return this.http.get<any>(
      `${this.API_URL}/predictions/user/gameweek/${gameweek}/total`,
      { headers: this.getHeaders() }
    );
  }

  // Get another user's predictions for a specific gameweek
  getOtherUserPredictions(userId: number, gameweek: number): Observable<any> {
    return this.http.get<any>(
      `${this.API_URL}/predictions/user/${userId}/gameweek/${gameweek}`,
      { headers: this.getHeaders() }
    );
  }

  // Get user's predictions
  getUserPredictions(): Observable<any> {
    return this.http.get<any>(
      `${this.API_URL}/predictions/my-predictions`,
      { headers: this.getHeaders() }
    );
  }

  // Submit predictions for multiple fixtures
  submitPredictions(predictions: Array<{fixtureId: number, homeScore: number, awayScore: number, isDouble?: boolean}>): Observable<any> {
    const payload = predictions.map(p => ({
      ...p,
      isDouble: Boolean(p.isDouble)
    }));
    
    return this.http.post<any>(
      `${this.API_URL}/predictions/batch`,
      { predictions: payload },
      { headers: this.getHeaders() }
    );
  }

  // Submit single prediction
  submitPrediction(fixtureId: number, homeScore: number, awayScore: number, isDouble: boolean = false): Observable<any> {
    return this.createPrediction({ fixtureId, homeScore, awayScore, isDouble: Boolean(isDouble) });
  }

  // Get leaderboard
  getLeaderboard(): Observable<StandingsResponse> {
    return this.http.get<StandingsResponse>(
      `${this.API_URL}/predictions/leaderboard`,
      { headers: this.getHeaders() }
    );
  }

  // Delete prediction
  deletePrediction(predictionId: number): Observable<any> {
    return this.http.delete<any>(
      `${this.API_URL}/predictions/${predictionId}`,
      { headers: this.getHeaders() }
    );
  }
}