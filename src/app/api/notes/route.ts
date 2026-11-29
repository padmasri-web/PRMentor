import { NextRequest, NextResponse } from "next/server";
import { isReadOnlyMode, setPRNote } from "@/lib/store";

export async function PUT(req: NextRequest) {
  if (isReadOnlyMode()) {
    return NextResponse.json(
      { error: "PRMentor is in read-only showcase mode." },
      { status: 403 },
    );
  }
  try {
    const body = (await req.json()) as { prKey?: string; note?: string };
    if (!body.prKey?.trim()) {
      return NextResponse.json(
        { error: "prKey is required." },
        { status: 400 },
      );
    }
    const notes = await setPRNote(body.prKey.trim(), body.note ?? "");
    return NextResponse.json({ notes });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
