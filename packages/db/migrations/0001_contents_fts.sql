-- Full-Text Search (FTS5) virtual table for instant content search
CREATE VIRTUAL TABLE IF NOT EXISTS contents_fts USING fts5(
  content_id UNINDEXED,
  site_id UNINDEXED,
  title,
  excerpt,
  body_html
);

CREATE TRIGGER IF NOT EXISTS contents_fts_insert AFTER INSERT ON contents BEGIN
  INSERT INTO contents_fts (content_id, site_id, title, excerpt, body_html)
  VALUES (new.id, new.site_id, new.title, new.excerpt, new.body_html);
END;

CREATE TRIGGER IF NOT EXISTS contents_fts_update AFTER UPDATE ON contents BEGIN
  DELETE FROM contents_fts WHERE content_id = old.id;
  INSERT INTO contents_fts (content_id, site_id, title, excerpt, body_html)
  VALUES (new.id, new.site_id, new.title, new.excerpt, new.body_html);
END;

CREATE TRIGGER IF NOT EXISTS contents_fts_delete AFTER DELETE ON contents BEGIN
  DELETE FROM contents_fts WHERE content_id = old.id;
END;
