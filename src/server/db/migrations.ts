import type Database from 'better-sqlite3';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_core_tables_and_indexes',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'United States',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'trader',
        is_verified_trader INTEGER NOT NULL DEFAULT 0,
        preferences_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS watchlists (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_watchlists_user_id ON watchlists(user_id);

      CREATE TABLE IF NOT EXISTS chart_layouts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        chart_type TEXT NOT NULL,
        indicators_json TEXT NOT NULL,
        drawings_json TEXT NOT NULL,
        compare_symbol TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_chart_layouts_user_symbol ON chart_layouts(user_id, symbol);

      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        condition_type TEXT NOT NULL,
        threshold_value REAL NOT NULL,
        keyword TEXT,
        channels_json TEXT NOT NULL,
        cooldown_minutes INTEGER NOT NULL DEFAULT 15,
        active INTEGER NOT NULL DEFAULT 1,
        last_triggered_at TEXT,
        trigger_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_alerts_active_symbol ON alerts(active, symbol);
      CREATE INDEX IF NOT EXISTS idx_alerts_user_id ON alerts(user_id);

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        alert_id TEXT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        category TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'in_app',
        read INTEGER NOT NULL DEFAULT 0,
        dedupe_key TEXT UNIQUE,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS paper_portfolios (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL DEFAULT 'Paper Trading Portfolio',
        cash_balance REAL NOT NULL DEFAULT 100000,
        initial_balance REAL NOT NULL DEFAULT 100000,
        currency TEXT NOT NULL DEFAULT 'USD',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS paper_orders (
        id TEXT PRIMARY KEY,
        portfolio_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        order_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        limit_price REAL,
        filled_price REAL,
        fee REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        filled_at TEXT,
        FOREIGN KEY (portfolio_id) REFERENCES paper_portfolios(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_paper_orders_status_symbol ON paper_orders(status, symbol);
      CREATE INDEX IF NOT EXISTS idx_paper_orders_user_created ON paper_orders(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS paper_positions (
        id TEXT PRIMARY KEY,
        portfolio_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        quantity REAL NOT NULL,
        avg_entry_price REAL NOT NULL,
        realized_pnl REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        UNIQUE(portfolio_id, symbol),
        FOREIGN KEY (portfolio_id) REFERENCES paper_portfolios(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_paper_positions_portfolio ON paper_positions(portfolio_id);

      CREATE TABLE IF NOT EXISTS paper_trades (
        id TEXT PRIMARY KEY,
        portfolio_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        quantity REAL NOT NULL,
        entry_price REAL NOT NULL,
        exit_price REAL,
        fee REAL NOT NULL DEFAULT 0,
        realized_pnl REAL NOT NULL DEFAULT 0,
        executed_at TEXT NOT NULL,
        FOREIGN KEY (portfolio_id) REFERENCES paper_portfolios(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_paper_trades_user_exec ON paper_trades(user_id, executed_at DESC);

      CREATE TABLE IF NOT EXISTS prop_accounts (
        user_id TEXT PRIMARY KEY,
        plan_type TEXT NOT NULL DEFAULT 'two',
        plan_size REAL NOT NULL DEFAULT 50000,
        coupon_applied REAL NOT NULL DEFAULT 0,
        paid INTEGER NOT NULL DEFAULT 0,
        phase TEXT NOT NULL DEFAULT '1',
        profit REAL NOT NULL DEFAULT 0,
        high_water_mark REAL NOT NULL DEFAULT 50000,
        day_start_equity REAL NOT NULL DEFAULT 50000,
        failed INTEGER NOT NULL DEFAULT 0,
        positions_json TEXT NOT NULL DEFAULT '[]',
        kyc_status TEXT NOT NULL DEFAULT 'none',
        kyc_doc_name TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS prop_payouts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        date TEXT NOT NULL,
        method TEXT NOT NULL,
        destination TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_prop_payouts_user ON prop_payouts(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS broker_connections (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_name TEXT NOT NULL,
        account_label TEXT NOT NULL,
        status TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        encrypted_tokens TEXT,
        last_sync_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(user_id, provider),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_broker_connections_user ON broker_connections(user_id);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        details TEXT NOT NULL,
        ip_address TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON audit_logs(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS news_cache (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        source TEXT NOT NULL,
        url TEXT NOT NULL,
        published_at TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        region TEXT NOT NULL,
        category TEXT NOT NULL,
        sentiment TEXT,
        sentiment_source TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_news_published ON news_cache(published_at DESC);

      CREATE TABLE IF NOT EXISTS community_posts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        bias TEXT NOT NULL,
        title TEXT NOT NULL,
        analysis TEXT NOT NULL,
        entry_price REAL,
        target_price REAL,
        stop_price REAL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_community_posts_created ON community_posts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_community_posts_symbol ON community_posts(symbol);

      CREATE TABLE IF NOT EXISTS community_comments (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_community_comments_post ON community_comments(post_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS community_reactions (
        post_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, user_id),
        FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS community_follows (
        follower_id TEXT NOT NULL,
        followee_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (follower_id, followee_id)
      );

      CREATE TABLE IF NOT EXISTS community_blocks (
        blocker_id TEXT NOT NULL,
        blocked_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (blocker_id, blocked_id)
      );

      CREATE TABLE IF NOT EXISTS community_reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'prop_firm_pro_features',
    sql: `
      ALTER TABLE prop_accounts ADD COLUMN payout_cycle TEXT NOT NULL DEFAULT 'biweekly';
      ALTER TABLE prop_accounts ADD COLUMN split_upgrade INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE prop_accounts ADD COLUMN challenge_bonus REAL NOT NULL DEFAULT 0;
      ALTER TABLE prop_accounts ADD COLUMN trading_days INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE prop_accounts ADD COLUMN is_free_trial INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE prop_accounts ADD COLUMN trade_history_json TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    version: 3,
    name: 'mt5_worldwide_bridge',
    sql: `
      CREATE TABLE IF NOT EXISTS mt5_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        login_id TEXT NOT NULL,
        server_name TEXT NOT NULL,
        broker_company TEXT NOT NULL,
        account_mode TEXT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        leverage INTEGER NOT NULL DEFAULT 100,
        balance REAL NOT NULL DEFAULT 50000,
        equity REAL NOT NULL DEFAULT 50000,
        margin_free REAL NOT NULL DEFAULT 50000,
        status TEXT NOT NULL DEFAULT 'PENDING_EA',
        ea_key_hash TEXT,
        encrypted_bridge_token TEXT,
        positions_json TEXT NOT NULL DEFAULT '[]',
        last_sync_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_mt5_accounts_user ON mt5_accounts(user_id);
      CREATE INDEX IF NOT EXISTS idx_mt5_accounts_ea_hash ON mt5_accounts(ea_key_hash);
    `,
  },
  {
    version: 4,
    name: 'production_orders_and_payout_ops',
    sql: `
      CREATE TABLE IF NOT EXISTS prop_orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        plan_type TEXT NOT NULL,
        plan_size REAL NOT NULL,
        coupon_code TEXT NOT NULL DEFAULT '',
        payout_cycle TEXT NOT NULL DEFAULT 'biweekly',
        split_upgrade INTEGER NOT NULL DEFAULT 0,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'usd',
        payment_provider TEXT NOT NULL DEFAULT 'stripe',
        stripe_session_id TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        paid_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_prop_orders_user ON prop_orders(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_prop_orders_stripe ON prop_orders(stripe_session_id);

      ALTER TABLE prop_payouts ADD COLUMN source_type TEXT NOT NULL DEFAULT 'prop';
      ALTER TABLE prop_payouts ADD COLUMN source_account_id TEXT;
      ALTER TABLE prop_payouts ADD COLUMN tx_ref TEXT;
      ALTER TABLE prop_payouts ADD COLUMN reviewed_at TEXT;
    `,
  },
];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(
      (r) => r.version
    )
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const applyTx = db.transaction(() => {
      db.exec(migration.sql);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
      ).run(migration.version, migration.name, new Date().toISOString());
    });
    applyTx();
  }
}
