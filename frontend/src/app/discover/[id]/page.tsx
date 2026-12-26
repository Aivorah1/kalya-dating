import Connect from '@/components/Connect';

export default function Page({ params }: { params: { id: string } }) {
  return <Connect key={params.id} id={params.id} />;
}
