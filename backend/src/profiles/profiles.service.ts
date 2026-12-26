import { validateProfile } from './validation';
import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';

export interface Profile {
  id: string;
  display_name: string;
  date_of_birth: string;
  gender: string;
  bio?: string;
  avatar_url?: string;
  language: string;
  broad_region?: string;
  relationship_intent?: string;
  is_email_verified: boolean;
  is_age_verified: boolean;
  plan: string;
  is_active: boolean;
  is_discoverable: boolean;
  created_at: string;
}

@Injectable()
export class ProfilesService {
  private supabase: SupabaseClient;

  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
  }

  async device(owner:string,enabled:boolean,sub:any){
    if(typeof enabled!=='boolean'|| typeof sub?.endpoint!=='string' || sub.endpoint.length>1500 ||
        !sub.keys?.auth || !sub.keys?.p256dh) throw new ForbiddenException('Invalid subscription');
    let url:URL;
    try{url=new URL(sub.endpoint);}catch{throw new ForbiddenException('Invalid endpoint');}
    const supported = ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname)
      || url.hostname.endsWith('.notify.windows.com');
    if(url.protocol!=='https:' || url.username || url.password || url.port || url.hash || !supported){
      throw new ForbiddenException('Unsupported notification provider');
    }
    const endpoint=sub.endpoint;
    if(enabled) {
      await this.supabase.from('web_devices').upsert({owner,endpoint,subscription:{endpoint,keys:sub.keys}}).throwOnError();
    } else {
      await this.supabase.from('web_devices').delete().eq('owner',owner).eq('endpoint',endpoint).throwOnError();
    }
    return {enabled};
  }

  async notices(owner:string,body?:{id?:string;social?:boolean}) {
    if(typeof body?.social==='boolean') {
      await this.supabase.from('profiles').update({social_alerts:body.social}).eq('id',owner).throwOnError();
    }
    if(body?.id) {
      const query=this.supabase.from('notices').update({read_at:new Date().toISOString()}).eq('owner',owner).is('read_at',null);
      if(body.id!=='all') query.eq('id',body.id);
      await query.throwOnError();
    }
    const {data}=await this.supabase.from('notices').select('id,kind,read_at,created_at')
      .eq('owner',owner).order('created_at',{ascending:false}).limit(100).throwOnError();
    const profile=await this.supabase.from('profiles').select('social_alerts').eq('id',owner).single().throwOnError();
    return {notices:data,social:profile.data.social_alerts};
  }

  async portrait(actor:string,item:string){
    const {data,error}=await this.supabase.rpc('view_portrait',{actor,item});
    if(!data||error)throw new ForbiddenException('Photo unavailable.');
    return {image:'data:image/jpeg;base64,'+data};
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error || !data) return null;
    delete data.verification_token;
    return data as Profile;
  }

  async updateProfile(userId: string, updates: Partial<Profile>): Promise<Profile> {
    const allowed = new Set(['display_name', 'gender', 'bio', 'show_age', 'language',
      'broad_region', 'relationship_intent', 'is_discoverable']);
    if (!updates || Object.keys(updates).some(key => !allowed.has(key))) {
      throw new ForbiddenException('Invalid profile field');
    }
    validateProfile(updates);
    const { data, error } = await this.supabase
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select()
      .single();
    if (error || !data) {
      throw new NotFoundException('Profile not found');
    }
    delete data.verification_token;
    return data as Profile;
  }

  async deleteAccount(userId: string, email: string, password: string, confirm: boolean) {
    if (confirm !== true || !password || typeof password !== 'string') throw new ForbiddenException('Confirm deletion with your password.');
    const auth = createClient(this.config.getOrThrow<string>('supabase.url'), this.config.getOrThrow<string>('supabase.anonKey'),
      { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || data.user?.id !== userId) throw new ForbiddenException('Password verification failed.');
    const result = await this.supabase.rpc('request_erasure', { actor: userId });
    if (result.error) {
      await auth.auth.signOut({ scope: 'local' });
      throw new ForbiddenException('Could not queue account deletion.');
    }
  }
}
