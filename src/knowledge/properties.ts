import { getDb } from "../db/database.js";

export type PropertyRow = {
  ref: string;
  title: string;
  property_type: string | null;
  transaction_type: string | null;
  price: number | null;
  area_m2: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  location: string | null;
  features: string | null;
  description: string | null;
  url: string | null;
};

export function replaceAllProperties(rows: PropertyRow[]): void {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM properties").run();
    const ins = db.prepare(`
      INSERT INTO properties (
        ref, title, property_type, transaction_type, price, area_m2,
        bedrooms, bathrooms, location, features, description, url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of rows) {
      ins.run(
        r.ref,
        r.title,
        r.property_type,
        r.transaction_type,
        r.price,
        r.area_m2,
        r.bedrooms,
        r.bathrooms,
        r.location,
        r.features,
        r.description,
        r.url
      );
    }
  });
  tx();
}

export type SearchFilters = {
  transaction_type?: string;
  property_type?: string;
  max_price?: number;
  min_price?: number;
  min_bedrooms?: number;
  location_contains?: string;
  features_any?: string[];
  ref?: string;
  limit?: number;
};

export function searchProperties(filters: SearchFilters): PropertyRow[] {
  const db = getDb();
  const limit = Math.min(Math.max(filters.limit ?? 15, 1), 50);
  const conditions: string[] = ["1=1"];
  const params: unknown[] = [];

  if (filters.ref) {
    conditions.push("ref = ?");
    params.push(filters.ref.trim());
    const sql = `SELECT ref, title, property_type, transaction_type, price, area_m2,
      bedrooms, bathrooms, location, features, description, url
      FROM properties WHERE ${conditions.join(" AND ")}
      LIMIT ?`;
    params.push(limit);
    return db.prepare(sql).all(...params) as PropertyRow[];
  }

  if (filters.transaction_type) {
    conditions.push("LOWER(transaction_type) = LOWER(?)");
    params.push(filters.transaction_type.trim());
  }
  if (filters.property_type) {
    conditions.push("LOWER(property_type) LIKE LOWER(?)");
    params.push(`%${filters.property_type.trim()}%`);
  }
  if (filters.max_price != null) {
    conditions.push("(price IS NOT NULL AND price <= ?)");
    params.push(filters.max_price);
  }
  if (filters.min_price != null) {
    conditions.push("(price IS NOT NULL AND price >= ?)");
    params.push(filters.min_price);
  }
  if (filters.min_bedrooms != null) {
    conditions.push("(bedrooms IS NOT NULL AND bedrooms >= ?)");
    params.push(filters.min_bedrooms);
  }
  if (filters.location_contains) {
    conditions.push("(location IS NOT NULL AND LOWER(location) LIKE LOWER(?))");
    params.push(`%${filters.location_contains.trim()}%`);
  }

  if (filters.features_any && filters.features_any.length > 0) {
    const orParts = filters.features_any.map((feat) => {
      params.push(`%${feat.toLowerCase().trim()}%`);
      return "LOWER(COALESCE(features, '')) LIKE ?";
    });
    conditions.push(`(${orParts.join(" OR ")})`);
  }

  const sql = `SELECT ref, title, property_type, transaction_type, price, area_m2,
    bedrooms, bathrooms, location, features, description, url
    FROM properties WHERE ${conditions.join(" AND ")}
    ORDER BY price IS NULL, price ASC LIMIT ?`;
  params.push(limit);

  return db.prepare(sql).all(...params) as PropertyRow[];
}

export function countProperties(): number {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as c FROM properties").get() as { c: number };
  return row.c;
}
