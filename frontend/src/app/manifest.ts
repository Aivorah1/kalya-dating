import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {name:'KALYA',short_name:'KALYA',start_url:'/',display:'standalone',
    background_color:'#FFF6EF',theme_color:'#960525',
    icons:[{src:'/ruby/hearts.webp',sizes:'356x356',type:'image/webp'}]};
}
