import type { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { deleteDocument } from "@/lib/ingest";
import { visitorId } from "@/lib/visitor";

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  const visitor = await visitorId();
  if (!ObjectId.isValid(id)) return Response.json({ error: "Not found" }, { status: 404 });

  const { documents } = await collections();
  // Visitors can delete only their own uploads, never the shared samples.
  const doc = await documents.findOne({ _id: new ObjectId(id), owner: visitor });
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });

  await deleteDocument(doc._id);
  return new Response(null, { status: 204 });
}
