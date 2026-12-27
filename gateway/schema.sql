-- No search terms, dialogue, raw address, browser ID or model output.
CREATE TABLE IF NOT EXISTS yue_usage (
    day TEXT NOT NULL,
    visitor TEXT NOT NULL,
    network TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('lookup','chat')),
    request TEXT NOT NULL,
    created INTEGER NOT NULL,
    tokens INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('reserved','ok','failed')),
    PRIMARY KEY (day,visitor,request)
);
CREATE INDEX IF NOT EXISTS yue_network ON yue_usage (day,network,created);
CREATE TRIGGER IF NOT EXISTS yue_expire AFTER INSERT ON yue_usage
BEGIN
  DELETE FROM yue_usage WHERE day < NEW.day;
END;
