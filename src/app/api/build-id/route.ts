import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { resolveBuildId } from "@/lib/errors/build-id";

export const dynamic = "force-dynamic";

function readNextBuildId(): string {
  try {
    return readFileSync(join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    return "";
  }
}

export function GET() {
  const id = resolveBuildId(process.env, readNextBuildId());
  return NextResponse.json(
    { id },
    { headers: { "Cache-Control": "no-store" } },
  );
}
