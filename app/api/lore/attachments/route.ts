import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import db from "@/lib/db";
import { requirePermission } from "@/lib/auth";

export const runtime = "nodejs";
const maxFileSize = 750 * 1024 * 1024;
const attachmentDirectory = path.join(process.cwd(), "data", "lore-attachments");

export async function POST(request: Request) {
  let storedPath = "";
  try {
    await requirePermission("lore");
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > maxFileSize + 1024 * 1024) return NextResponse.json({ error: "Files must be 750 MB or smaller." }, { status: 413 });
    const form = await request.formData();
    const pageId = positiveId(form.get("pageId"));
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file to attach." }, { status: 400 });
    if (!db.prepare("SELECT id FROM lore_pages WHERE id = ?").get(pageId)) return NextResponse.json({ error: "Lore page not found." }, { status: 404 });
    if (!isAllowedType(file.type)) return NextResponse.json({ error: "Attach an image, video, or text file." }, { status: 400 });
    if (!file.size || file.size > maxFileSize) return NextResponse.json({ error: "Files must be between 1 byte and 750 MB." }, { status: 400 });
    const originalName = safeOriginalName(file.name);
    const storedName = `${randomUUID()}${path.extname(originalName).toLowerCase().slice(0, 12)}`;
    await mkdir(attachmentDirectory, { recursive: true });
    storedPath = path.join(attachmentDirectory, storedName);
    await writeFile(storedPath, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
    db.prepare("INSERT INTO lore_attachments (lore_page_id, original_name, stored_name, mime_type, size) VALUES (?, ?, ?, ?, ?)").run(pageId, originalName, storedName, file.type, file.size);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (storedPath) await unlink(storedPath).catch(() => undefined);
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to attach files." }, { status: 403 });
    console.error("Lore attachment upload failed:", error);
    return NextResponse.json({ error: "Could not upload the attachment." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requirePermission("lore");
    const body = await request.json();
    const id = positiveId(body.id);
    const attachment = db.prepare("SELECT stored_name AS storedName FROM lore_attachments WHERE id = ?").get(id) as { storedName: string } | undefined;
    if (!attachment) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    await unlink(path.join(attachmentDirectory, path.basename(attachment.storedName))).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    db.prepare("DELETE FROM lore_attachments WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to remove attachments." }, { status: 403 });
    if (error instanceof Error && error.message.startsWith("Invalid")) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Lore attachment delete failed:", error);
    return NextResponse.json({ error: "Could not remove the attachment." }, { status: 500 });
  }
}

function isAllowedType(type: string): boolean {
  return type.startsWith("image/") || type.startsWith("video/") || type.startsWith("text/");
}
function safeOriginalName(name: string): string {
  const safe = name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 180);
  return safe || "lore-attachment";
}
function positiveId(value: FormDataEntryValue | unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid attachment record.");
  return id;
}
