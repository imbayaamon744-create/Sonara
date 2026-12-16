import { LibraryList } from './LibraryList';

export default function LibraryPage() {
  return (
    <div className="px-4 pb-10 pt-20 sm:px-6">
      <h1 className="mb-6 font-display text-3xl font-bold">Your Library</h1>
      <LibraryList variant="page" />
    </div>
  );
}
