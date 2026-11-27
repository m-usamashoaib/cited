import type { NextRequest } from "next/server";
import { readableDocument } from "@/lib/access";
import { collections } from "@/lib/db";
import { visitorId } from "@/lib/visitor";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/documents/[id]/file">) {
  const { id } = await ctx.params;
  const doc = await readableDocument(id, await visitorId());
  if (!doc) return new Response("Not found", { status: 404 });

  const { files } = await collections();
  const file = await files.findOne({ _id: doc._id });
  if (!file) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(file.data.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${doc.name.replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
