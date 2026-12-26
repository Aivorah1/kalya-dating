import { isUUID } from 'class-validator';
import { validatePreferences } from '../profiles/validation';
import { Injectable, ServiceUnavailableException, NotFoundException, BadRequestException } from '@nestjs/common';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';

export interface DiscoveryPreferences {
  interested_in: string[];
  min_age: number;
  max_age: number;
  languages: string[];
  allowed_regions: string[];
  age_expansion_enabled: boolean;
}

export interface MatchProfile {
  id: string;
  display_name: string;
  broad_region: string | null;
  relationship_intent: string | null;
  avatar_url: string | null;
  is_age_verified: boolean;
  languages: string[] | null;
  age: number | null;
}

@Injectable()
export class DiscoveryService {
  private supabase: SupabaseClient;

  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
  }

  async getPreferences(userId: string): Promise<DiscoveryPreferences> {
    const { data, error } = await this.supabase
      .from('discovery_preferences')
      .select('*')
      .eq('user_id', userId)
      .single();
    if (error || !data) {
      // Create default preferences
      const { data: created } = await this.supabase
        .from('discovery_preferences')
        .insert({ user_id: userId })
        .select()
        .single();
      return created as DiscoveryPreferences;
    }
    return data as DiscoveryPreferences;
  }

  async updatePreferences(userId: string, prefs: Partial<DiscoveryPreferences>) {
    const allowed = new Set(['intent','min_age', 'max_age', 'interested_in', 'languages', 'allowed_regions', 'age_expansion_enabled', 'preferred_min', 'preferred_max']);
    if (!prefs || Object.keys(prefs).some(key => !allowed.has(key))) {
      throw new BadRequestException('Invalid preference field');
    }
    validatePreferences({ ...await this.getPreferences(userId), ...prefs });
    const { data, error } = await this.supabase
      .from('discovery_preferences')
      .update(prefs)
      .eq('user_id', userId)
      .select()
      .single();
    if (error || !data) {
      throw new NotFoundException('Preferences not found');
    }
    return data;
  }

  private async cards(viewer: string, target: string | null, amount: number, skip = false) {
    if (!Number.isInteger(amount) || amount < 1 || amount > 50 || (target !== null && !isUUID(target))) {
      throw new BadRequestException('Invalid discovery query');
    }
    const { data, error } = await this.supabase.rpc('discovery_cards', { viewer, target, amount, skip_card: skip });
    if (error) throw new ServiceUnavailableException('Discovery is temporarily unavailable.');
    return data as MatchProfile[];
  }

  async page(actor:string,amount:number,cursor?:string,region?:string,language?:string) {
    if ((cursor!==undefined&&!isUUID(cursor)) || (region!==undefined&&(typeof region!=='string'||region.length>80)) ||
        (language!==undefined&&(typeof language!=='string'||!/^[a-z]{2,3}$/.test(language)))) throw new BadRequestException('Invalid discovery filters.');
    const {data,error}=await this.supabase.rpc('discovery_page',{actor,amount,after_id:cursor??null,
      region_filter:region??null,lang:language??null});
    if(error) throw new ServiceUnavailableException('Refresh discovery.');
    return {candidates:data.slice(0,amount),next_cursor:data.length>amount?data[amount-1].id:null};
  }

  // Preview the same eligible pool without recording impressions or returning signup timestamps.
  async overview(actor:string) {
    const {candidates}=await this.page(actor,12);
    if(!candidates.length) return {profiles:[]};
    const cards:MatchProfile[]=candidates;
    const since=new Date(Date.now()-7*86400000).toISOString();
    const {data,error}=await this.supabase.from('profiles').select('id')
      .in('id',cards.map(c=>c.id)).gte('created_at',since);
    if(error) throw new ServiceUnavailableException('Refresh discovery.');
    const recent=new Set(data.map(p=>p.id));
    const profiles=cards.map(({id,display_name,broad_region,avatar_url,age})=>({
      id,display_name,broad_region,avatar_url,age,isNew:recent.has(id),
    })).sort((a,b)=>Number(b.isNew)-Number(a.isNew)).slice(0,6);
    return {profiles};
  }

  async findMatches(viewer: string, amount = 20) {
    const matches = await this.cards(viewer, null, amount);
    return { matches, noSuitable: matches.length === 0 };
  }

  async getPublicProfile(target: string, viewer: string, skip = false) {
    const [card] = await this.cards(viewer, target, 1, skip);
    if (!card) throw new NotFoundException('Profile not available');
    return card;
  }
}
