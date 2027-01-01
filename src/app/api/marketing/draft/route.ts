import type { NextRequest } from "next/server";
import { POST as runXiAVAgentRequest } from "@/app/api/agent/route";

export const runtime = "nodejs";
export const maxDuration = 30;

// A dedicated server endpoint marks marketing requests for the plan meter.
// The general agent endpoint does not trust a client-supplied quota flag.
export async function POST(request: NextRequest) {
  return runXiAVAgentRequest(request);
}
