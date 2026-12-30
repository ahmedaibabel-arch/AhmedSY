CREATE TABLE maptiler_connection (
  owner TEXT PRIMARY KEY NOT NULL,
  vault TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
