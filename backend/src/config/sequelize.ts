/* filepath: backend/src/config/sequelize.ts */
import { Sequelize } from 'sequelize';
import pg from 'pg';
import { assertDatabaseMigrated } from '../database/migrator';
import { DATABASE_CONFIG, DATABASE_URL } from './database-env';

const isProd = process.env.NODE_ENV === 'production';

// Sequelize writes UTC into timestamp-without-time-zone columns. pg would
// otherwise interpret the same kickoff in the Node host's local time zone.
// Scope the override to this ORM and leave timestamptz and binary data alone.
const dialectModule = {
  ...pg,
  types: {
    ...pg.types,
    getTypeParser(oid: number, format: 'text' | 'binary' = 'text') {
      if (oid === pg.types.builtins.TIMESTAMP && format === 'text') {
        const parse = pg.types.getTypeParser(pg.types.builtins.TIMESTAMPTZ);
        return (value: string) => parse(value + '+00');
      }
      return pg.types.getTypeParser(oid, format);
    },
  },
};

let sequelize: Sequelize;

// Prefer DATABASE_URL in prod (Neon/Render), fall back to discrete vars in dev
if (DATABASE_URL) {
  sequelize = new Sequelize(DATABASE_URL, {
    dialect: 'postgres',
    dialectModule,
    logging: false,
    dialectOptions: {
      // Neon/hosted PG often require SSL
      ssl: { require: true, rejectUnauthorized: false },
    },
    pool: { max: 5, min: 0, acquire: 30000, idle: 10000 },
  });
} else {
  sequelize = new Sequelize({
    database: DATABASE_CONFIG.database,
    username: DATABASE_CONFIG.user,
    password: DATABASE_CONFIG.password,
    host: DATABASE_CONFIG.host,
    port: DATABASE_CONFIG.port,
    dialect: 'postgres',
    dialectModule,
    logging: isProd ? false : console.log,
    pool: { max: 5, min: 0, acquire: 30000, idle: 10000 },
  });
}

export { sequelize };

export const connectDatabase = async (): Promise<void> => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connected');

    // Register models
    require('../models/User');
    require('../models/Team');
    require('../models/Fixture');
    require('../models/Prediction');
    require('../models/League');
    require('../models/LeagueMembership');
    require('../models/SyncRun');
    require('../models/HeadToHead');

    // Set up associations
    const { setupAssociations } = require('../models/associations');
    setupAssociations();

    await assertDatabaseMigrated();
    console.log('✅ Database migrations are current');
  } catch (err) {
    console.error('❌ DB connection error:', err);
    throw err;
  }
};
