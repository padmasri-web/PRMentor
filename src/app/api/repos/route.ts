import { NextRequest, NextResponse } from "next/server";
import { invalidatePRCache, validateGitHubRepo } from "@/lib/github";
import {
  addSelectedRepo,
  getResolvedToken,
  isReadOnlyMode,
  normalizeRepoSlug,
  removeSelectedRepo,
} from "@/lib/store";

export async function POST(req: NextRequest) {
  if (isReadOnlyMode()) {
    return NextResponse.json(
      { error: "PRMentor is in read-only showcase mode." },
      { status: 403 },
    );
  }
  try {
    const body = (await req.json()) as { repo?: string };
    const slug = normalizeRepoSlug(body.repo ?? "");
    if (!slug) {
      return NextResponse.json(
        { error: "Enter a repository as owner/repo or a full GitHub URL." },
        { status: 400 },
      );
    }

    const { token } = await getResolvedToken();
    const check = await validateGitHubRepo(slug, token);
    if (!check.ok || !check.canonicalSlug) {
      return NextResponse.json(
        { error: check.error || "Repository validation failed." },
        { status: 404 },
      );
    }

    const config = await addSelectedRepo(check.canonicalSlug);
    invalidatePRCache();
    return NextResponse.json({
      config,
      addedRepo: {
        slug: check.canonicalSlug,
        description: check.description ?? null,
        stars: check.stars ?? 0,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (isReadOnlyMode()) {
    return NextResponse.json(
      { error: "PRMentor is in read-only showcase mode." },
      { status: 403 },
    );
  }
  try {
    const body = (await req.json()) as { repo?: string };
    if (!body.repo?.trim()) {
      return NextResponse.json(
        { error: "Repository slug is required." },
        { status: 400 },
      );
    }

    const config = await removeSelectedRepo(body.repo);
    invalidatePRCache();
    return NextResponse.json({ config });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
