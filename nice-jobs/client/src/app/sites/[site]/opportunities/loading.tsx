import { OpportunitiesSkeleton } from "@client/components/ui/loading-skeleton";

export default function Loading() {
  return <main className="nj-public-inner"><OpportunitiesSkeleton label="Loading opportunities" /></main>;
}
