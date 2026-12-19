-- Richard AI Studio database schema. Safe to run more than once.
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL DEFAULT '',
  password_hash text,
  plan text NOT NULL DEFAULT 'free',
  usage integer NOT NULL DEFAULT 0,
  chat_usage integer NOT NULL DEFAULT 0,
  video_usage integer NOT NULL DEFAULT 0,
  period text NOT NULL DEFAULT '',
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  email text NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_email ON sessions (email);

CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email text NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL DEFAULT 'resource',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS projects_user_created ON projects (user_email, created_at DESC);

-- Email confirmation and password reset tokens (stored as hashes, short-lived, used once).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS action_tokens (
  token_hash text PRIMARY KEY,
  kind text NOT NULL,
  email text NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS action_tokens_email ON action_tokens (email, kind);

-- Classes, students, assignments and submissions.
-- Students join with a class code and a display name. They do not need an email address.
CREATE TABLE IF NOT EXISTS classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_email text NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  name text NOT NULL,
  join_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS classes_teacher ON classes (teacher_email);

CREATE TABLE IF NOT EXISTS class_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS class_students_class ON class_students (class_id);

CREATE TABLE IF NOT EXISTS assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assignments_class ON assignments (class_id);

CREATE TABLE IF NOT EXISTS submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES class_students(id) ON DELETE CASCADE,
  answer text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id)
);

-- Quizzes: questions and correct answers are stored on the assignment; students get the questions without the answers.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS quiz jsonb;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS score integer;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS total integer;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS answers jsonb;

-- Messages: teacher to whole class, teacher to one student, or student to teacher.
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  from_role text NOT NULL CHECK (from_role IN ('teacher', 'student')),
  from_student_id uuid REFERENCES class_students(id) ON DELETE CASCADE,
  to_student_id uuid REFERENCES class_students(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_class ON messages (class_id, created_at);

-- One-time migrations. Accounts that existed before email confirmation was required are treated as confirmed.
CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name = 'grandfather_verified') THEN
    UPDATE users SET email_verified = true;
    INSERT INTO schema_migrations (name) VALUES ('grandfather_verified');
  END IF;
END $$;
