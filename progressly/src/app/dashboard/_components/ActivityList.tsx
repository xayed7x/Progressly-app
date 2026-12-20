import ActivityCard from "./ActivityCard";
import type { ActivityReadWithCategory } from "@/lib/types";

type ActivityListProps = {
  activities: ActivityReadWithCategory[];
  onActivityUpdated: () => void;
};

/** Vertical timeline. Activities arrive already sorted by the parent. */
export default function ActivityList({ activities, onActivityUpdated }: ActivityListProps) {
  if (!activities || activities.length === 0) return null;
  return (
    <ol className="w-full">
      {activities.map((activity, index) => (
        <ActivityCard
          key={activity.id}
          activity={activity}
          index={index}
          isLast={index === activities.length - 1}
          onActivityUpdated={onActivityUpdated}
          isPendingSync={(activity as any).isPendingSync || false}
        />
      ))}
    </ol>
  );
}
