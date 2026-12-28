import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { PredictionService } from '../../services/prediction.service';
import { trophyNames } from '../../models/trophies';
import { Profile, Summary, periods, stats } from './stats';
import { Card, crestImages, renderCard } from './cards';

type Page = 'My profile'|'Statistics'|'Team insights'|'Trophy cabinet'|'Trophy details'|'Share cards';

@Component({
  standalone:true, host:{'[class.inner]':"page !== 'My profile'"}, imports:[CommonModule], selector:'app-profile',
  templateUrl:'./profile.component.html', styleUrls:['./profile.component.scss']
})
export class ProfileComponent implements OnInit, OnDestroy {
  @Input() name = '';
  @Input() shareWeek?: number;
  preparing = false;
  private readonly cache = new Map<string,string>();
  page: Page = 'My profile';
  private trail: Page[] = [];
  private request?: Subscription;
  data?: Profile;
  season!: Summary;
  report!: Summary;
  error = false;
  periods = periods;
  period = 0;
  icons = crestImages;
  names = trophyNames;
  selected = 0;
  chart: 'Points'|'Rank'|'Exact' = 'Points';
  readonly charts = ['Points','Rank','Exact'] as const;
  weekIndex = 0;
  readonly sorts = ['outcome','exact','points'] as const;
  sort: typeof this.sorts[number] = 'outcome';
  cards: Card[] = ['Player','Results','Predictions'];
  card: Card = 'Player';
  week = 0;
  preview = '';
  message = '';
  private generation = 0;
  private canShare = false;
  showShareHelp = false;
  private file?: File;

  constructor(private service: PredictionService, private el: ElementRef<HTMLElement>) {}
  ngOnInit() { this.load(); }
  ngOnDestroy() { this.request?.unsubscribe(); this.generation++; }

  load() {
    this.error=false;
    this.request=this.service.profile().subscribe({
      next:({data})=>{
        this.data=data;
        this.season=stats(data);
        this.filter(0);
        if (this.shareWeek) {
          this.trail.push('My profile');
          this.page='Share cards';
          this.card='Predictions';
          this.week=this.options.includes(this.shareWeek) ? this.shareWeek : 0;
          void this.render();
        }
      },
      error:()=>this.error=true
    });
  }

  go(page:Page, back=false) {
    if (!back) this.trail.push(this.page);
    this.page=page;
    if (page==='Statistics') this.revealBar();
    if (page==='Share cards') this.choose('Player');
    requestAnimationFrame(()=>{
      const host=this.el.nativeElement;
      host.closest('dialog')?.scrollTo(0,0);
      host.querySelector('h2')?.focus({preventScroll:true});
    });
  }
  back(){ this.go(this.trail.pop() ?? 'My profile', true); }
  filter(i:number) {
    this.period=i;
    this.report=i ? stats(this.data!,i) : this.season;
    this.weekIndex=Math.max(0,this.report.weeks.length-1);
    if (this.page==='Statistics') this.revealBar();
  }
  revealBar() {
    requestAnimationFrame(()=>{
      const selected = this.el.nativeElement.querySelector<HTMLElement>('.bars [aria-pressed=true]');
      if (selected?.parentElement) {
        const bar = selected.parentElement;
        bar.scrollLeft += selected.getBoundingClientRect().left - bar.getBoundingClientRect().left - bar.clientWidth/2;
      }
    });
  }
  get teams() {
    return [...this.report.teams].sort((a,b)=>b[this.sort]-a[this.sort] || a.name.localeCompare(b.name));
  }
  get bars() {
    const values=this.report.weeks.map(w=>this.chart==='Points'?w.weeklyPoints:this.chart==='Exact'?w.exact:w.overallRank);
    const max=Math.max(1,...values.map(v=>v??0));
    return values.map((value,i)=>({week:this.report.weeks[i].gameweek,value,
      height: value ? 100*(this.chart==='Rank'? max-value+1:value)/max : 0}));
  }
  get options() {
    return [...new Set(this.data!.picks.filter(p=>this.card==='Predictions' ||
      (p.result && this.data!.history.some(w=>w.gameweek===p.gameweek))).map(p=>p.gameweek))].reverse();
  }
  get upcoming() { return this.data!.picks.some(p=>p.gameweek===this.week && p.upcoming); }
  choose(card:Card) {
    this.card=card;
    this.week=this.options[0]??0;
    void this.render();
  }
  get filename() { return 'PL-'+this.card+(this.card==='Player'?'':'-GW'+this.week)+'.png'; }
  async render() {
    const generation=++this.generation;
    this.message='';
    this.file=undefined;
    this.showShareHelp=false;
    this.canShare=false;
    this.preparing=false;
    if (!this.week && this.card!=='Player') {
      this.preview='';
      return;
    }
    this.preparing=true;
    try {
      const key=this.filename;
      const url=this.cache.get(key) ?? await renderCard(this.card,this.name,this.data!,this.season,this.week);
      if (generation!==this.generation) return;
      const image=new Image();
      image.src=url;
      await image.decode();
      if (generation!==this.generation) return;
      if (this.cache.size>=3 && !this.cache.has(key)) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key,url);
      this.preview=url;
      if(typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
        const bytes=Uint8Array.from(atob(url.split(',')[1]), c=>c.charCodeAt(0));
        this.file=new File([bytes],this.filename,{type:'image/png'});
        this.canShare=navigator.canShare({files:[this.file]});
      }
    } catch {
      if (generation===this.generation) {
        this.preview='';
        this.message='Unable to prepare this card. Please try again.';
      }
    } finally {
      if(generation===this.generation) this.preparing=false;
    }
  }
  async share() {
    if(this.preparing || !this.preview) return;
    if(!this.file || !this.canShare) {
      this.showShareHelp=true;
      return;
    }
    try { await navigator.share({files:[this.file]}); }
    catch(e) {
      if ((e as Error).name!=='AbortError') this.showShareHelp=true;
    }
  }
}
