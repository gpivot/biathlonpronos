/** Chargement d'une page TennisPronos : le menu du bas reste celui du layout tennis. */
export default function Loading() {
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-6" aria-busy="true">
      <div className="h-9 w-40 animate-pulse rounded-full bg-card" />
      <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
      <div className="h-48 animate-pulse rounded-2xl border border-border bg-card" />
    </div>
  );
}
