import { PRMentorDashboard } from "@/components/PRMentorDashboard";
import { getPublicConfig } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialConfig = await getPublicConfig();
  return <PRMentorDashboard initialConfig={initialConfig} />;
}
