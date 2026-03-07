-- PostgreSQL initialization script for Chennai Finance
-- This script runs automatically when PostgreSQL container starts

-- Create extension for UUID support
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create extension for performance monitoring
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";

-- Create schema
CREATE SCHEMA IF NOT EXISTS public;

-- Create a role for the application (optional, if needed)
-- DO $$
-- BEGIN
--   IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
--     CREATE ROLE app_user WITH LOGIN PASSWORD 'app_password';
--   END IF;
-- END
-- $$;

-- Grant privileges
-- GRANT USAGE ON SCHEMA public TO app_user;
-- GRANT CREATE ON SCHEMA public TO app_user;

-- Enable logging for query performance
-- This helps identify slow queries
ALTER SYSTEM SET log_statement = 'all';
ALTER SYSTEM SET log_duration = true;
ALTER SYSTEM SET log_min_duration_statement = 1000; -- Log queries taking more than 1 second

-- Set up connection limits for performance
ALTER SYSTEM SET max_connections = 200;
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET effective_cache_size = '1GB';

-- Comment for identification
COMMENT ON DATABASE chennai_finance IS 'Chennai Finance Micro-Loan Management System Database';

-- Display initialization completion
DO $$
BEGIN
  RAISE NOTICE 'Chennai Finance PostgreSQL database initialized successfully!';
  RAISE NOTICE 'Database: chennai_finance';
  RAISE NOTICE 'UUID extension enabled';
  RAISE NOTICE 'Performance monitoring enabled';
END $$;
