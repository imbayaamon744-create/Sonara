import { QueueList } from '@/features/player/components/QueueList';

export default function QueuePage() {
  return (
    <div className="px-4 pb-8 pt-20 sm:px-6">
      <h1 className="mb-6 font-display text-3xl font-bold">Queue</h1>
      <QueueList />
    </div>
  );
}
