-- Dedicated ledger. Existing daily_calls and earlier yue_usage tables are not rewritten.
-- Cost is integer 10^-8 RMB, including any reservation still in flight.
CREATE TABLE IF NOT EXISTS yue_budget (
    day TEXT NOT NULL,
    visitor TEXT NOT NULL,
    network TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('expand','analyze','example','chat')),
    request TEXT NOT NULL,
    created INTEGER NOT NULL,
    amount INTEGER NOT NULL CHECK(amount >= 0),
    state TEXT NOT NULL CHECK(state IN ('reserved','ok','failed')),
    PRIMARY KEY (day,visitor,request)
);
CREATE INDEX IF NOT EXISTS yue_budget_network ON yue_budget (day,network,created);
CREATE TRIGGER IF NOT EXISTS yue_budget_expire AFTER INSERT ON yue_budget
BEGIN
  DELETE FROM yue_budget WHERE day < NEW.day;
END;
