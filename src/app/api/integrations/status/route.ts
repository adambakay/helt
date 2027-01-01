import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/store";

export async function GET() {
  const status = await getIntegrationStatus();
  return NextResponse.json(status);
}
