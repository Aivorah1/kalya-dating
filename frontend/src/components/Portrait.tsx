'use client';
import {useState,useEffect} from 'react';
import Image, {type ImageProps} from 'next/image';
import {apiAuthed,supabase} from '@/lib/supabase';

export function Portrait({src,...props}:Omit<ImageProps,'src'|'alt'> & {src?:string;alt?:string}){
  const [image,setImage]=useState<{src:string;url:string}>();
  useEffect(()=>{
    if(!src?.startsWith('/portrait/'))return;
    let active=true;
    supabase.auth.getSession().then(async({data})=>{
      if(!data.session)return;
      const result=await apiAuthed<{image:string}>('/profiles'+src,data.session.access_token);
      if(active)setImage({src,url:result.image});
    }).catch(()=>{if(active)setImage(undefined);});
    return ()=>{active=false;};
  },[src]);
  const url=src?.startsWith('/avatars/')?src:image&&image.src===src?image.url:'/avatars/dawn.svg';
  return <Image width={240} height={240} {...props} unoptimized src={url} alt={props.alt||''}/>;
}
