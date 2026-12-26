import { BadRequestException } from '@nestjs/common';

export const genders = ['male', 'female', 'non_binary', 'transgender', 'other', 'prefer_not_to_say'];
export const avatars = ['dawn', 'lotus', 'moon', 'hills', 'bloom', 'wave'].map(name => '/avatars/' + name + '.svg');

function fail(reason: string): never {
  throw new BadRequestException(reason);
}

export function validateProfile(data: Record<string, unknown>) {
  if ('interests' in data && (!Array.isArray(data.interests) || data.interests.length > 8 ||
      !data.interests.every(v => typeof v === 'string' && /^[\p{L}\p{M} -]{1,30}$/u.test(v)))) {
    fail('Choose up to eight interests using words only.');
  }
  if ('gender' in data && (typeof data.gender !== 'string' || !genders.includes(data.gender))) fail('Choose a valid gender.');
  if ('display_name' in data && (typeof data.display_name !== 'string' ||
    data.display_name.trim().length < 2 || data.display_name.length > 40)) {
    fail('Use 2 to 40 characters for your display name.');
  }
  if ('language' in data && (typeof data.language !== 'string' || !/^[a-z]{2,3}$/.test(data.language))) {
    fail('Choose a language.');
  }
  if ('relationship_intent' in data && (typeof data.relationship_intent !== 'string' || !['long_term','short_term','friendship','networking','unsure'].includes(data.relationship_intent))) {
    fail('Choose a valid relationship goal.');
  }
  for (const key of ['show_age', 'is_discoverable']) {
    if (key in data && typeof data[key] !== 'boolean') fail('Invalid privacy setting.');
  }
  for (const key of ['display_name','bio','broad_region']) {
    const value = data[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > (key === 'bio' ? 500 : 80)) fail('Check your profile text.');
    if (/\b(fuck|shit|bitch|asshole)\b/i.test(value.normalize('NFKC'))) fail('Please keep profile text respectful.');
    if (/https?:\/\/|@|(?:\d[\s.-]*){9}/i.test(value)) fail('Keep contact details out of your public profile.');
  }
}

export function validatePreferences(input: Record<string, unknown>) {
  if(input.intent!=null&&!['long_term','short_term','friendship','networking','unsure'].includes(String(input.intent)))fail('Choose a relationship goal.');
  const { min_age: min, max_age: max, interested_in: interests } = input;
  if (typeof min !== 'number' || typeof max !== 'number' || !Number.isInteger(min) ||
    !Number.isInteger(max) || min < 18 || max > 99 || min > max) fail('Choose an age range between 18 and 99.');
  const { preferred_min: low, preferred_max: high } = input;
  if ((low != null || high != null) && (typeof low !== 'number' || typeof high !== 'number' ||
      !Number.isInteger(low) || !Number.isInteger(high) || low < min || low > high || high > max)) {
    fail('Keep the preferred range within the minimum and maximum ages.');
  }
  if (!Array.isArray(interests) || !interests.length || !interests.every(g => genders.includes(g))) {
    fail('Select at least one gender.');
  }
  for (const key of ['languages','allowed_regions']) {
    const values = input[key];
    if (!Array.isArray(values) || values.length > 20 ||
        !values.every(v => typeof v === 'string' && v.trim().length && v.length <= 60)) {
      fail('Check your languages and regions.');
    }
  }
  if (typeof input.age_expansion_enabled !== 'boolean') fail('Invalid age expansion setting.');
}
