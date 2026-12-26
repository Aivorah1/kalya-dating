import { BadRequestException } from '@nestjs/common';

// kalya.pool checks both members' region preferences for discovery and requests.
// Only app_metadata (set by an operator) can authorize a demo namespace.
function reserved(value:unknown) {
  return typeof value==='string' && /^demo-[a-f0-9]{10} · /i.test(value.trim());
}

export function demoRegion(group:string|undefined, value:unknown) {
  if(!group) {
    if(reserved(value))throw new BadRequestException('Choose a regular region.');
    return value;
  }
  if(typeof value!=='string') throw new BadRequestException('Choose a demo region.');
  const prefix='Demo-'+group+' · ';
  const city=value.trim();
  if(!city)throw new BadRequestException('Choose a demo region.');
  return city.startsWith(prefix)?city:prefix+city;
}

export function demoRegions(group:string|undefined, values:unknown) {
  if(!group)return values;
  if(!Array.isArray(values)||!values.length)
    throw new BadRequestException('Keep at least one region for the demo group.');
  return values.map(value=>demoRegion(group,value));
}
