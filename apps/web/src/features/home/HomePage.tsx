function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage() {
  return (
    <div className="bg-gradient-to-b from-[rgb(var(--art-color))] to-transparent to-[18rem] px-4 pb-6 pt-20 sm:px-6">
      <h1 className="text-3xl font-bold sm:text-4xl">{greeting()}</h1>
      <p className="mt-2 text-muted">Home rails arrive in the Discovery phase.</p>
    </div>
  );
}
