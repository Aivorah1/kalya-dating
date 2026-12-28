import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';
import { allowsLocalDob, isAdultBirthDate } from '../config/age-check';
import sharp from 'sharp';
import { ProfilesService } from '../profiles/profiles.service';
import { avatars, validatePreferences, validateProfile } from '../profiles/validation';

@Injectable()
export class OnboardingService {
  private db: SupabaseClient;

  constructor(private config: ConfigService, private profiles: ProfilesService) {
    this.db = createClient(config.getOrThrow<string>('supabase.url'), config.getOrThrow<string>('supabase.serviceRoleKey'));
  }

  private localAgeCheck() {
    return allowsLocalDob(this.config);
  }

  private async reviewStatus(id: string) {
    const {data,error} = await this.db.from('age_reviews').select('status').eq('user_id',id).maybeSingle();
    if (error) throw new ServiceUnavailableException('Could not load the review status.');
    return data?.status || 'available';
  }

  async requestReview(id: string) {
    if (process.env.AGE_REVIEW_ENABLED !== 'true') throw new ForbiddenException('Reviews unavailable');
    const status = await this.reviewStatus(id);
    if (status === 'approved') throw new BadRequestException('Age already verified.');
    if (status === 'pending' || status === 'appealed') return {submitted:true,status};
    const result = status === 'declined'
      ? await this.db.from('age_reviews').update({status:'appealed',requested_at:new Date().toISOString()}).eq('user_id',id).eq('status','declined')
      : await this.db.from('age_reviews').upsert({user_id:id},{ignoreDuplicates:true});
    if (result.error) throw new BadRequestException('Review unavailable');
    return {submitted:true,status:await this.reviewStatus(id)};
  }

  async state(id: string) {
    const [profile, prefs, photo] = await Promise.all([
      this.db.from('profiles').select('date_of_birth,display_name,gender,bio,interests,language,broad_region,relationship_intent,avatar_url,show_age,is_discoverable,request_fields,plan,verification_provider,is_email_verified,is_age_verified,profile_saved_at,avatar_decided_at,privacy_accepted_at,community_accepted_at')
        .eq('id', id).single(),
      this.db.from('discovery_preferences').select('*').eq('user_id', id).single(),
      this.db.from('pending_profile_photos').select('submitted_at').eq('user_id', id).maybeSingle(),
    ]);
    if (!profile.data || !prefs.data || photo.error) throw new ServiceUnavailableException('Could not load setup.');
    const { verification_provider, date_of_birth, ...p } = profile.data;
    // Includes existing members who were waiting for the old review queue.
    // Never override a prior decision or treat email as proof of age.
    if (process.env.AGE_REVIEW_ENABLED !== 'true' && p.is_email_verified && !p.is_age_verified
        && verification_provider === null && isAdultBirthDate(date_of_birth)) {
      const saved = await this.db.from('profiles')
        .update({ is_age_verified: true, verification_provider: 'declared_dob' })
        .eq('id', id).eq('date_of_birth', date_of_birth).eq('is_email_verified', true)
        .eq('is_age_verified', false).is('verification_provider', null).select('id').maybeSingle();
      if (saved.error) throw new ServiceUnavailableException('Could not save setup. Please try again.');
      if (!saved.data) {
        // Another tab may have completed the same step.
        const current = await this.db.from('profiles').select('is_age_verified,verification_provider').eq('id',id).single();
        if (!current.data?.is_age_verified || current.data.verification_provider !== 'declared_dob')
          throw new ServiceUnavailableException('Account status changed. Please refresh.');
      }
      p.is_age_verified = true;
    }
    if (verification_provider === 'local_dob' && !this.localAgeCheck()) p.is_age_verified = false;
    const steps = [
      { step: 'email_verified', completed: p.is_email_verified },
      { step: 'adult_gate', completed: p.is_age_verified },
      { step: 'profile_setup', completed: !!p.profile_saved_at },
      { step: 'avatar', completed: !!p.avatar_decided_at },
      { step: 'preferences', completed: !!prefs.data.saved_at },
      { step: 'privacy', completed: !!p.privacy_accepted_at && !!p.community_accepted_at },
    ];
    const review = process.env.AGE_REVIEW_ENABLED === 'true' ? await this.reviewStatus(id) : null;
    return { needsBirthDate: date_of_birth === null, review, localAgeCheck: this.localAgeCheck(), profile: p, preferences: prefs.data, pendingPhoto: !!photo.data, steps };
  }

  private async requireSteps(id: string, before: string) {
    const { steps } = await this.state(id);
    for (const item of steps) {
      if (item.step === before) return;
      if (!item.completed) throw new ForbiddenException('Finish earlier setup steps first.');
    }
    throw new BadRequestException('Unknown setup step');
  }

  private async save(id: string, fields: Record<string, unknown>) {
    const { error } = await this.db.from('profiles').update(fields).eq('id', id).select('id').single();
    if (error) throw new BadRequestException('Could not save your changes.');
    return { saved: true };
  }

  async recordBirthDate(id: string, date: string, terms: boolean) {
    if (!isAdultBirthDate(date) || terms !== true) throw new BadRequestException('You must be 18 or older and accept the terms.');
    const result = await this.db.from('profiles').update({ date_of_birth: date })
      .eq('id', id).eq('is_email_verified', true).eq('is_age_verified', false)
      .is('date_of_birth', null).select('id').maybeSingle();
    if (result.error || !result.data) throw new BadRequestException('Could not set birth date. Refresh and try again.');
    return { saved: true };
  }

  async completeAdultGate(id: string, dateOfBirth: string) {
    if (!this.localAgeCheck()) throw new ForbiddenException('Age verification is awaiting provider approval.');
    const cutoff = new Date();
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 18);
    if (typeof dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ||
      dateOfBirth > cutoff.toISOString().slice(0, 10)) throw new BadRequestException('KALYA is for adults only.');
    const { data } = await this.db.from('profiles').select('date_of_birth').eq('id', id).single();
    if (!data || data.date_of_birth !== dateOfBirth) throw new BadRequestException('Use the birth date you registered with.');
    return this.save(id, { is_age_verified: true, verification_provider: 'local_dob' });
  }

  async setupProfile(id: string, displayName: string, gender: string, bio = '', language = 'en',
    broadRegion = '', relationshipIntent = 'unsure', showAge = true, interests: string[] = []) {
    await this.requireSteps(id, 'profile_setup');
    const profile = { display_name: displayName, gender, bio, language, broad_region: broadRegion,
      relationship_intent: relationshipIntent, show_age: showAge, interests };
    validateProfile(profile);
    return this.save(id, { ...profile, display_name: displayName.trim(), profile_saved_at: new Date().toISOString() });
  }

  async setAvatar(id: string, avatarUrl: string, photo?: Buffer) {
    await this.requireSteps(id, 'avatar');
    const now = new Date().toISOString();
    if (photo) {
      let jpeg: Buffer;
      try {
        const image = sharp(photo, { limitInputPixels: 25000000, failOn: 'warning' });
        const info = await image.metadata();
        if (!['jpeg', 'png', 'webp'].includes(info.format) || (info.pages || 1) !== 1) throw new Error();
        jpeg = await image.rotate().resize(640, 640, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
      } catch {
        throw new BadRequestException('Choose a valid JPEG, PNG or WebP image.');
      }
      const { error } = await this.db.from('pending_profile_photos').upsert({
        user_id: id, revision:crypto.randomUUID(),scanned:false,jpeg_base64: jpeg.toString('base64'), submitted_at: now,
      });
      if (error) throw new BadRequestException('Could not submit photo.');
      return this.save(id, { avatar_decided_at: now });
    }
    if (avatarUrl !== '' && !avatars.includes(avatarUrl)) throw new BadRequestException('Select a provided avatar.');
    const { error } = await this.db.from('pending_profile_photos').delete().eq('user_id', id);
    if (error) throw new BadRequestException('Could not clear the pending photo.');
    return this.save(id, { avatar_url: avatarUrl || avatars[0], avatar_decided_at: now });
  }

  async setPreferences(id: string, interestedIn: string[], minAge: number, maxAge: number,
    languages: string[] = [], allowedRegions: string[] = [], ageExpansionEnabled = false, preferredMin = null as number | null, preferredMax = null as number | null,intent:string|null=null) {
    await this.requireSteps(id, 'preferences');
    const values = { intent,interested_in: interestedIn, min_age: minAge, max_age: maxAge, languages,
      allowed_regions: allowedRegions, age_expansion_enabled: ageExpansionEnabled, preferred_min: preferredMin, preferred_max: preferredMax };
    validatePreferences(values);
    const { error } = await this.db.from('discovery_preferences')
      .update({ ...values, saved_at: new Date().toISOString() }).eq('user_id', id).select('id').single();
    if (error) throw new BadRequestException('Could not save preferences.');
    return { saved: true };
  }

  async finish(id: string, privacy: boolean, community: boolean, visible: boolean, requestFields?: string[]) {
    await this.requireSteps(id, 'privacy');
    if (privacy !== true || community !== true || typeof visible !== 'boolean') {
      throw new BadRequestException('Review the privacy notice and community guidelines.');
    }
    const allowed = new Set(['photo','age','region','bio','intent','languages','interests']);
    if (requestFields !== undefined && (!Array.isArray(requestFields) || requestFields.length > allowed.size ||
        requestFields.some(field => !allowed.has(field)) || new Set(requestFields).size !== requestFields.length)) {
      throw new BadRequestException('Choose valid connection request privacy options.');
    }
    const now = new Date().toISOString();
    return this.save(id, {
      privacy_accepted_at: now, community_accepted_at: now, is_discoverable: visible,
      ...(requestFields === undefined ? {} : {request_fields: requestFields}),
    });
  }
}
