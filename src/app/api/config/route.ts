import { NextRequest, NextResponse } from "next/server";
import { invalidatePRCache } from "@/lib/github";
import { getPublicConfig, isReadOnlyMode, updateConfig } from "@/lib/store";

export async function GET() {
  try {
    const config = await getPublicConfig();
    return NextResponse.json(config);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function PUT(req: NextRequest) {
  if (isReadOnlyMode()) {
    return NextResponse.json(
      { error: "PRMentor is in read-only showcase mode." },
      { status: 403 },
    );
  }
  try {
    const body = (await req.json()) as {
      username?: string;
      token?: string | null;
      selectedRepos?: string[];
    };

    let resolvedUsername = body.username;

    if (typeof body.token === "string" && body.token.trim()) {
      const verifyRes = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${body.token.trim()}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "PRMentor-App",
        },
        cache: "no-store",
      });

      if (!verifyRes.ok) {
        return NextResponse.json(
          {
            error:
              verifyRes.status === 401
                ? "GitHub rejected this token (401 Unauthorized). Check that it is valid and not expired."
                : `Could not verify token (GitHub HTTP ${verifyRes.status}).`,
          },
          { status: 400 },
        );
      }

      if (!resolvedUsername?.trim()) {
        const userJson = (await verifyRes.json()) as { login?: string };
        if (userJson.login) {
          resolvedUsername = userJson.login;
        }
      }
    }

    const updated = await updateConfig({
      username: resolvedUsername,
      token: body.token,
      selectedRepos: body.selectedRepos,
    });

    invalidatePRCache();
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
