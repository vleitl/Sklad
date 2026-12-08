import { NextResponse } from "next/server";
import { sql } from "kysely";
import { apiUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { badRequest, errorResponse, unauthorized } from "@/lib/api";
import { issueRequestSchema, type IssueResponse } from "@/lib/issue-types";

/** Výdej dílu. Idempotentní podle id: opakované odeslání z offline fronty nic nezdvojí. */
export async function POST(request: Request) {
  const session = await apiUser(["skladnik", "admin"]);
  if (!session) return unauthorized();

  const parsed = issueRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest();
  const body = parsed.data;

  try {
    const result = await asUser(session.uid, async (tx) => {
      const { rows } = await sql<{ result: { duplicate: boolean; qty?: number; below_min?: boolean } }>`
        select sklad.issue_part(${body.id}, ${body.partId}, ${body.locationId}, ${body.machineId},
                                ${body.qty}, ${body.clientTime}, ${body.note}) as result`.execute(tx);
      return rows[0].result;
    });
    const response: IssueResponse = { duplicate: result.duplicate, qty: result.qty, belowMin: result.below_min };
    return NextResponse.json(response);
  } catch (err) {
    return errorResponse(err);
  }
}
