import { UserDashboardSkeleton } from "@/components/features/user/UserDashboardSkeleton"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <div className="frame workspace portfolio">
      <UserDashboardSkeleton />
      <PageLoadingMark label="Loading portfolio" />
    </div>
  )
}
