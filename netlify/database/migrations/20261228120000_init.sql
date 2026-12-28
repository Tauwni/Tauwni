CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Limite les essais de mot de passe et les créations de compte en rafale.
CREATE TABLE attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX attempts_key_at ON attempts(key, at);

CREATE TABLE clients (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX clients_user ON clients(user_id);

-- Formules. Tous les montants sont en centimes.
CREATE TABLE services (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX services_user ON services(user_id);

-- Prestations. Le nom de la formule est recopié : la modifier ou la supprimer
-- ensuite ne change pas l'historique. `rev` change à chaque modification : un appareil
-- resté sur une ancienne version ne peut pas écraser la nouvelle.
CREATE TABLE jobs (
  id UUID PRIMARY KEY,
  rev UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id UUID NOT NULL,
  service_id UUID,
  service_name TEXT NOT NULL,
  vehicle TEXT NOT NULL DEFAULT '',
  date DATE NOT NULL,
  time TEXT NOT NULL DEFAULT '',
  done BOOLEAN NOT NULL DEFAULT false,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, user_id),
  FOREIGN KEY (client_id, user_id) REFERENCES clients(id, user_id),
  FOREIGN KEY (service_id, user_id) REFERENCES services(id, user_id) ON DELETE SET NULL (service_id)
);
CREATE INDEX jobs_user_date ON jobs(user_id, date);
CREATE INDEX jobs_client ON jobs(client_id);
CREATE INDEX jobs_service ON jobs(service_id);

-- Échéances : une prestation en a une ou plusieurs ; payée si paid_on est rempli.
CREATE TABLE payments (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,
  job_id UUID NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  due_date DATE NOT NULL,
  paid_on DATE,
  method TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (job_id, user_id) REFERENCES jobs(id, user_id) ON DELETE CASCADE
);
CREATE INDEX payments_user ON payments(user_id);
CREATE INDEX payments_job ON payments(job_id);
