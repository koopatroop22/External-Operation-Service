import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import db from "@/lib/db";

export const runtime = "nodejs";
const attachmentDirectory = path.join(process.cwd(), "data", "lore-attachments");

export async function GET(_request: Request, { params }: { params: Promise<{ attachmentId: string }> }) {
  try {
    const { attachmentId } = await params;
    const id = Number(attachmentId);
    if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    const attachment = db.prepare("SELECT original_name AS name, stored_name AS storedName, mime_type AS mimeType, size FROM lore_attachments WHERE id = ?").get(id) as { name: string; storedName: string; mimeType: string; size: number } | undefined;
    if (!attachment) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    const file = await readFile(path.join(attachmentDirectory, path.basename(attachment.storedName)));
    const encodedName = encodeURIComponent(attachment.name).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": attachment.mimeType,
        "Content-Length": String(attachment.size),
        "Content-Disposition": `attachment; filename="download"; filename*=UTF-8''${encodedName}`,
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Lore attachment download failed:", error);
    return NextResponse.json({ error: "Could not download the attachment." }, { status: 404 });
  }
}
