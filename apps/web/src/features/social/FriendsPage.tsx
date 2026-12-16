import { FriendActivityList } from './FriendActivityList';

/** Friend activity as a page (phones and tablets, where the side panel isn't shown). */
export default function FriendsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-10 pt-20 sm:px-6">
      <h1 className="mb-6 font-display text-3xl font-bold">Friend activity</h1>
      <FriendActivityList />
    </div>
  );
}
