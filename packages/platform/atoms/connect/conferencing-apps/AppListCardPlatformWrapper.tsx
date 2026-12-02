import { WEBAPP_URL } from "@calcom/lib/constants";
import type { AppListCardProps } from "@calcom/ui/components/app-list-card";
import { AppListCard } from "@calcom/ui/components/app-list-card";

export default function AppListCardPlatformWrapper(props: AppListCardProps) {
  const logo = `${WEBAPP_URL}${props.logo}`;
  return <AppListCard {...props} logo={logo} />;
}
