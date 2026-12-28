import ConnectScreen from '@/components/ConnectScreen';

export default function Page({searchParams}:{searchParams:{tab?:string}}) {
  const tab=searchParams.tab;
  const current=tab==='incoming'||tab==='outgoing'?tab:'discover';
  return <ConnectScreen key={current} tab={current}/>;
}
