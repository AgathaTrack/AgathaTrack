-- Rollback for 109 (#3024). Drops freshness metadata only; no domain data is touched.
DROP TABLE IF EXISTS intelligence_evaluations;
