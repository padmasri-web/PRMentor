import { NextRequest, NextResponse } from "next/server";
import { fetchLivePRsForSelectedRepos } from "@/lib/github";
import { getPublicConfig, getResolvedToken } from "@/lib/store";

export async function GET(req: NextRequest) {
  try {
    const config = await getPublicConfig();
    const forceRefresh =
      !config.readOnly && req.nextUrl.searchParams.get("refresh") === "true";
    const { token } = await getResolvedToken();

    const data = await fetchLivePRsForSelectedRepos({
      username: config.username,
      selectedRepos: config.selectedRepos,
      token,
      forceRefresh,
    });

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
