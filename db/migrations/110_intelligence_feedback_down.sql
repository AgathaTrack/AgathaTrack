-- Rollback for 110 (#3025). Drops personal feedback rows only; no shared pet state is touched.
DROP TABLE IF EXISTS intelligence_feedback;
