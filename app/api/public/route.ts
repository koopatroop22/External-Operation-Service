import { NextResponse } from "next/server";
import db from "@/lib/db";
import { rankForProgress, ranks } from "@/lib/ranks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const operators = db.prepare(`
    SELECT u.name, u.rank_override, u.owo_approved, COALESCE(SUM(a.total), 0) AS points
    FROM users u LEFT JOIN assessments a ON a.user_id = u.id
    WHERE u.role = 'operator'
    GROUP BY u.id
    ORDER BY points DESC, u.name COLLATE NOCASE
  `).all() as { name: string; rank_override: string | null; owo_approved: number; points: number }[];

  const missions = db.prepare(`
    SELECT id, title, location, mission_date AS date, status, description, objectives
    FROM missions
    ORDER BY mission_date
  `).all();
  const lore = (db.prepare("SELECT id, title, category, summary, content, updated_at AS updatedAt FROM lore_pages ORDER BY category COLLATE NOCASE, title COLLATE NOCASE").all() as { id: number }[]).map((page) => ({
    ...page,
    attachments: db.prepare("SELECT id, original_name AS name, mime_type AS mimeType, size FROM lore_attachments WHERE lore_page_id = ? ORDER BY id").all(page.id),
  }));

  return NextResponse.json({
    operators: operators.map(({ name, points, rank_override, owo_approved }) => ({
      name,
      points,
      rank: rankForProgress(points, rank_override, owo_approved),
    })),
    missions,
    lore,
    ranks,
  });
}
